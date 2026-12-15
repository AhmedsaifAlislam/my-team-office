import { NextResponse } from 'next/server';
import { asc, desc } from 'drizzle-orm';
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
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { formatMemoryContext, retrieveAgentMemories } from '@/lib/memory/retrieval';

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'discussions.read', 'discussions/*'))) {
    return NextResponse.json({ ok: false, error: 'DISCUSSION_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const allDiscussions = await db
      .select()
      .from(discussions)
      .orderBy(desc(discussions.createdAt));
    const allMessages = await db.select().from(messages).orderBy(asc(messages.createdAt), asc(messages.seq), asc(messages.id));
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
    return NextResponse.json(
      { error: 'فشل جلب النقاشات', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'discussions.manage', 'discussions/*'))) {
    return NextResponse.json({ ok: false, error: 'CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      topic?: string;
      contextSource?: string;
      locationZone?: string;
      participantIds?: string[];
    };

    const topic = normalizeUserInput(body.topic, 500);

    if (!topic) {
      return NextResponse.json({ error: 'موضوع النقاش مطلوب' }, { status: 400 });
    }

    const session = auth.session!;
    const initiatorAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const team = await db.select().from(agents).orderBy(asc(agents.createdAt));
    const requestedParticipants = Array.isArray(body.participantIds)
      ? [...new Set(body.participantIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()))]
      : [];
    let selectedAgents = (
      requestedParticipants.length > 0
        ? team.filter((agent) => requestedParticipants.includes(agent.id))
        : team
    ).slice(0, 6);
    if (initiatorAgentId) {
      const initiator = team.find((agent) => agent.id === initiatorAgentId);
      if (!initiator) return NextResponse.json({ error: 'DISCUSSION_INITIATOR_NOT_FOUND' }, { status: 403 });
      selectedAgents = [initiator, ...selectedAgents.filter((agent) => agent.id !== initiatorAgentId)].slice(0, 6);
    }

    if (selectedAgents.length === 0) {
      return NextResponse.json({ error: 'لا يوجد موظفون مشاركون' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const discussionId = generateId('disc');
    const zone = body.locationZone || 'boardroom';

    await db.insert(discussions).values({
      id: discussionId,
      topic: topic,
      contextSource: body.contextSource || 'saif_prompt',
      locationZone: zone,
      status: 'open',
      currentPhase: 'proposal',
      initiatorId: initiatorAgentId ?? selectedAgents[0].id,
      createdAt: now,
      updatedAt: now,
    });

    const threadLog: Array<{ speaker: string; role: string; text: string }> = [];
    let previousMessageId: string | null = null;

    for (const member of selectedAgents) {
      const priorContext =
        threadLog.length === 0
          ? `الموضوع المطروح للنقاش النقدي: "${topic}". قدم تقييمك من زاوية دورك، اذكر الثغرات أو المخاطر الواقعية، ثم اقترح خطوة عملية.`
          : [
              `الموضوع: "${topic}"`,
              'آراء الزملاء السابقة في الجلسة:',
              ...threadLog.map((t) => `- ${t.speaker} (${t.role}): ${t.text}`),
              'ردّ بنقد بنّاء أو تعقيب أو إضافة عملية من زاويتك الخاصة دون تكرار حرفي لكلامهم.',
            ].join('\n');

      let replyText = '';
      let degraded = false;

      try {
        const memories = await retrieveAgentMemories(member.id, priorContext, 4).catch((error) => {
          console.warn('[discussions:memory] retrieval degraded safely', { agentId: member.id, error });
          return [];
        });
        const result = await generateForAgent(member, [
          { role: 'user', content: clipText(priorContext, 3000) },
        ], { memoryContext: formatMemoryContext(memories, 1800) });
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
      const stance = threadLog.length === 0 ? 'proposal' : 'critique';

      await db.insert(messages).values({
        id: msgId,
        discussionId,
        agentId: member.id,
        replyToMessageId: previousMessageId,
        phase: threadLog.length === 0 ? 'proposal' : 'critique',
        stance,
        content: replyText,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        seq: threadLog.length + 1,
        createdAt: new Date().toISOString(),
      });

      previousMessageId = msgId;
      threadLog.push({
        speaker: member.name,
        role: member.roleTitle,
        text: replyText,
      });
    }

    await db.insert(activityEvents).values({
      id: generateId('evt'),
      agentId: selectedAgents[0].id,
      eventType: 'message_posted',
      zone,
      summary: `جلسة نقاش نقدي حول "${topic}" بمشاركة ${selectedAgents.length} موظفين`,
      payloadJson: JSON.stringify({
        discussionId,
        participants: selectedAgents.map((a) => a.id),
      }),
      correlationId: discussionId,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json({ discussionId, messages: threadLog }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل تشغيل جلسة النقاش', details: String(error) },
      { status: 500 }
    );
  }
}