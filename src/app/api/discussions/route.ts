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
    const allMessages = await db.select().from(messages).orderBy(asc(messages.createdAt), asc(messages.seq), asc(messages.id));
    const session = auth.session!;
    const visibleDiscussionIds = new Set<string>();

    if (session.userType === 'owner' || session.userType === 'system') {
      for (const discussion of allDiscussions) visibleDiscussionIds.add(discussion.id);
    } else {
      if (session.userType !== 'agent') {
        return NextResponse.json({ ok: false, error: 'DISCUSSION_ACCESS_FORBIDDEN' }, { status: 403 });
      }
      const canonicalAgentId = await requireCanonicalAgentId(session.userId);
      for (const discussion of allDiscussions) {
        if (discussion.initiatorId === canonicalAgentId) visibleDiscussionIds.add(discussion.id);
      }
      for (const message of allMessages) {
        if (message.agentId === canonicalAgentId) visibleDiscussionIds.add(message.discussionId);
      }
    }

    const visibleMessages = allMessages.filter((message) => visibleDiscussionIds.has(message.discussionId));
    const visibleDiscussions = allDiscussions
      .filter((discussion) => visibleDiscussionIds.has(discussion.id))
      .map((discussion) => {
        const threadMessages = visibleMessages.filter((message) => message.discussionId === discussion.id);
        const participantIds = new Set<string>([discussion.initiatorId]);
        for (const message of threadMessages) {
          if (message.agentId) participantIds.add(message.agentId);
        }
        return {
          ...discussion,
          title: discussion.title || discussion.topic,
          participants: [...participantIds].join(','),
          messageCount: threadMessages.length,
        };
      });

    return NextResponse.json({ discussions: visibleDiscussions, messages: visibleMessages });
  } catch (error) {
    return NextResponse.json({ error: 'فشل جلب النقاشات', details: String(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const title = normalizeUserInput(body.title ?? body.topic, 160);
    const topic = normalizeUserInput(body.topic ?? body.title, 500);
    if (!title || !topic) return NextResponse.json({ error: 'عنوان وموضوع النقاش مطلوبان' }, { status: 400 });

    const rawParticipants = Array.isArray(body.participants)
      ? body.participants
      : Array.isArray(body.participantIds)
        ? body.participantIds
        : [];
    const requestedIds = [...new Set(rawParticipants
      .filter((value): value is string => typeof value === 'string' && value.trim())
      .map((value) => value.trim()))];
    if (requestedIds.length > 6) {
      return NextResponse.json({ error: 'الحد الأقصى للمشاركين ستة موظفين' }, { status: 400 });
    }

    const team = await db.select().from(agents).orderBy(asc(agents.createdAt));
    let selectedAgents = requestedIds.length
      ? requestedIds.map((id) => team.find((agent) => agent.id === id)).filter((agent): agent is (typeof team)[number] => Boolean(agent))
      : team.slice(0, 6);
    if (selectedAgents.length !== requestedIds.length && requestedIds.length) {
      return NextResponse.json({ error: 'أحد المشاركين المحددين غير موجود' }, { status: 422 });
    }

    const session = auth.session!;
    const requesterAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    if (requesterAgentId && !selectedAgents.some((agent) => agent.id === requesterAgentId)) {
      const requester = team.find((agent) => agent.id === requesterAgentId);
      if (requester) selectedAgents = [requester, ...selectedAgents].slice(0, 6);
    }
    if (!selectedAgents.length) {
      return NextResponse.json({ error: 'لا يوجد موظفون مشاركون' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const discussionId = generateId('disc');
    const zone = typeof body.locationZone === 'string' &&
      ['boardroom', 'desk', 'cafeteria', 'lazy_room'].includes(body.locationZone)
      ? body.locationZone
      : 'boardroom';
    const actorRole = session.userType === 'agent' ? 'agent' : session.userType === 'system' ? 'system' : 'user';
    const initiatorId = requesterAgentId ?? selectedAgents[0].id;
    const userMessageId = generateId('msg');
    const userMessage = {
      id: userMessageId,
      discussionId,
      agentId: requesterAgentId,
      role: actorRole,
      replyToMessageId: null,
      phase: 'proposal',
      stance: 'proposal',
      content: topic,
      risksFound: '[]',
      seq: 0,
      createdAt: now,
    };

    const threadLog: Array<{ speaker: string; role: string; text: string }> = [];
    const pendingMessages: Array<typeof messages.$inferInsert> = [];
    let previousMessageId: string | null = userMessageId;
    let sequence = 0;

    for (const member of selectedAgents) {
      const priorContext = threadLog.length === 0
        ? `عنوان النقاش: "${title}"\nالموضوع المطروح للنقاش النقدي: "${topic}". قدم تقييمك من زاوية دورك، اذكر الثغرات أو المخاطر الواقعية، ثم اقترح خطوة عملية.`
        : [
            `عنوان النقاش: "${title}"`,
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
        memoryContext = (await retrieveAgentMemories(
          { agentId: member.id, isOwner: false, projectIds },
          priorContext,
          { limit: 6, maxChars: 2400 },
        )).context;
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
      sequence += 1;
      const stance = threadLog.length === 0 ? 'proposal' : 'critique';
      pendingMessages.push({
        id: msgId,
        discussionId,
        agentId: member.id,
        role: 'agent',
        replyToMessageId: previousMessageId,
        phase: threadLog.length === 0 ? 'proposal' : 'critique',
        stance,
        content: replyText,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        seq: sequence,
        createdAt: new Date().toISOString(),
      });

      previousMessageId = msgId;
      threadLog.push({ speaker: member.name, role: member.roleTitle, text: replyText });
    }

    const completedAt = new Date().toISOString();
    const discussionRow = {
      id: discussionId,
      title,
      topic,
      contextSource: typeof body.contextSource === 'string' ? body.contextSource.slice(0, 120) : 'saif_prompt',
      locationZone: zone,
      status: 'open',
      currentPhase: 'proposal',
      initiatorId,
      createdAt: now,
      updatedAt: completedAt,
    };

    await db.transaction(async (tx) => {
      await tx.insert(discussions).values(discussionRow);
      await tx.insert(messages).values([userMessage, ...pendingMessages]);
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: requesterAgentId,
        eventType: 'discussion_created',
        zone,
        summary: `جلسة نقاش "${title}" بمشاركة ${selectedAgents.length} موظفين`,
        payloadJson: JSON.stringify({ discussionId, title, participants: selectedAgents.map((agent) => agent.id) }),
        createdAt: completedAt,
      });
    });

    const discussion = {
      ...discussionRow,
      participants: selectedAgents.map((agent) => agent.id).join(','),
      messageCount: 1 + threadLog.length,
    };
    return NextResponse.json({ ok: true, discussion, discussionId, messages: threadLog }, { status: 201 });
  } catch (error) {
    console.error('[discussions] create failed', error);
    return NextResponse.json({ ok: false, error: 'فشل تشغيل جلسة النقاش', details: String(error) }, { status: 500 });
  }
}
