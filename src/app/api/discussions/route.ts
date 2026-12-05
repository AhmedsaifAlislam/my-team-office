import { NextResponse } from 'next/server';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { agents, discussions, discussionMessages as messages, activityEvents } from '@/db/schema';
import { generateForAgent } from '@/lib/ai/router';
import {
  buildFallbackReply,
  cleanReply,
  clipText,
  isDegenerateReply,
  normalizeUserInput,
} from '@/lib/ai/guardrails';
import { generateId } from '@/lib/utils';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { getAgentProjectIds, retrieveAgentMemories } from '@/lib/memory/service';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const allDiscussions = await db.select().from(discussions).orderBy(desc(discussions.createdAt));
    const allMessages = await db.select().from(messages).orderBy(asc(messages.createdAt));
    const session = auth.session!;

    if (session.userType === 'owner' || session.userType === 'system') {
      return NextResponse.json({ discussions: allDiscussions, messages: allMessages });
    }

    const canonicalAgentId = await requireCanonicalAgentId(session.userId);
    const visibleDiscussionIds = new Set(
      allDiscussions
        .filter((discussion) => discussion.initiatorId === canonicalAgentId)
        .map((discussion) => discussion.id),
    );
    for (const message of allMessages) {
      if (message.agentId === canonicalAgentId) visibleDiscussionIds.add(message.discussionId);
    }

    return NextResponse.json({
      discussions: allDiscussions.filter((discussion) => visibleDiscussionIds.has(discussion.id)),
      messages: allMessages.filter((message) => visibleDiscussionIds.has(message.discussionId)),
    });
  } catch (error) {
    return NextResponse.json({ error: 'فشل جلب النقاشات', details: String(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const topic = normalizeUserInput(body.topic, 500);
    if (!topic) return NextResponse.json({ error: 'موضوع النقاش مطلوب' }, { status: 400 });

    const participantIds = Array.isArray(body.participantIds)
      ? body.participantIds.filter((value): value is string => typeof value === 'string')
      : [];
    const team = await db.select().from(agents).orderBy(asc(agents.createdAt));
    let selectedAgents = (
      participantIds.length > 0
        ? team.filter((agent) => participantIds.includes(agent.id))
        : team
    ).slice(0, 6);

    const session = auth.session!;
    const requesterAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    if (requesterAgentId && !selectedAgents.some((agent) => agent.id === requesterAgentId)) {
      const requester = team.find((agent) => agent.id === requesterAgentId);
      if (requester) selectedAgents = [requester, ...selectedAgents].slice(0, 6);
    }

    if (selectedAgents.length === 0) {
      return NextResponse.json({ error: 'لا يوجد موظفون مشاركون' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const discussionId = generateId('disc');
    const zone = typeof body.locationZone === 'string' &&
      ['boardroom', 'desk', 'cafeteria', 'lazy_room'].includes(body.locationZone)
      ? body.locationZone
      : 'boardroom';
    const actorRole = session.userType === 'agent' ? 'agent' : session.userType === 'system' ? 'system' : 'user';
    const actorAgentId = requesterAgentId;
    const initiatorId = requesterAgentId ?? selectedAgents[0].id;
    const userMessageId = generateId('msg');

    await db.transaction(async (tx) => {
      await tx.insert(discussions).values({
        id: discussionId,
        topic,
        contextSource: typeof body.contextSource === 'string' ? body.contextSource : 'saif_prompt',
        locationZone: zone,
        status: 'open',
        currentPhase: 'proposal',
        initiatorId,
        createdAt: now,
        updatedAt: now,
      });
      await tx.insert(messages).values({
        id: userMessageId,
        discussionId,
        agentId: actorAgentId,
        role: actorRole,
        replyToMessageId: null,
        phase: 'proposal',
        stance: 'proposal',
        content: topic,
        risksFound: '[]',
        seq: 0,
        createdAt: now,
      });
    });

    const threadLog: Array<{ speaker: string; role: string; text: string }> = [];
    let previousMessageId: string | null = userMessageId;
    let seq = 0;

    for (const member of selectedAgents) {
      const priorContext = threadLog.length === 0
        ? `الموضوع المطروح للنقاش النقدي: "${topic}". قدم تقييمك من زاوية دورك، اذكر الثغرات أو المخاطر الواقعية، ثم اقترح خطوة عملية.`
        : [
            `الموضوع: "${topic}"`,
            'آراء الزملاء السابقة في الجلسة:',
            ...threadLog.map((item) => `- ${item.speaker} (${item.role}): ${item.text}`),
            'ردّ بنقد بنّاء أو تعقيب أو إضافة عملية من زاويتك الخاصة دون تكرار حرفي لكلامهم.',
          ].join('\n');

      let replyText = '';
      let degraded = false;

      let memoryContext = '';
      try {
        const projectIds = await getAgentProjectIds(member.id);
        memoryContext = (await retrieveAgentMemories({ agentId: member.id, isOwner: false, projectIds }, topic)).context;
      } catch (memoryError) {
        console.warn(`[discussions] memory retrieval degraded for ${member.id}`, memoryError);
      }

      try {
        const result = await generateForAgent({ ...member, memoryContext }, [
          { role: 'user', content: clipText(priorContext, 3000) },
        ]);
        replyText = cleanReply(result.content, { maxChars: 1200 });
        degraded = Boolean(result.degraded) || isDegenerateReply(replyText, priorContext);
      } catch (error) {
        console.error(`[discussions] member ${member.id} failed`, error);
        degraded = true;
      }

      if (!replyText || degraded) {
        replyText = buildFallbackReply(member.name, 'weak');
        degraded = true;
      }

      const msgId = generateId('msg');
      seq += 1;
      const stance = threadLog.length === 0 ? 'proposal' : 'critique';
      const createdAt = new Date().toISOString();

      await db.insert(messages).values({
        id: msgId,
        discussionId,
        agentId: member.id,
        role: 'agent',
        replyToMessageId: previousMessageId,
        phase: threadLog.length === 0 ? 'proposal' : 'critique',
        stance,
        content: replyText,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        seq,
        createdAt,
      });

      previousMessageId = msgId;
      threadLog.push({ speaker: member.name, role: member.roleTitle, text: replyText });
    }

    const completedAt = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.update(discussions).set({ updatedAt: completedAt }).where(eq(discussions.id, discussionId));
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: requesterAgentId,
        eventType: 'discussion_created',
        zone,
        summary: `جلسة نقاش حول "${topic}" بمشاركة ${selectedAgents.length} موظفين`,
        payloadJson: JSON.stringify({ discussionId, participants: selectedAgents.map((agent) => agent.id) }),
        createdAt: completedAt,
      });
    });

    return NextResponse.json({ discussionId, messages: threadLog }, { status: 201 });
  } catch (error) {
    console.error('[discussions] create failed', error);
    return NextResponse.json({ error: 'فشل تشغيل جلسة النقاش', details: String(error) }, { status: 500 });
  }
}
