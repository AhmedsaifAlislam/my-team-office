import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextResponse } from 'next/server';
import { eq, desc, max } from 'drizzle-orm';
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
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { formatMemoryContext, retrieveAgentMemories } from '@/lib/memory/retrieval';

async function postAgentChat(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id: agentId } = await context.params;
    const body = (await req.json().catch(() => ({}))) as any;

    const rawInput =
      body.prompt ??
      body.message ??
      body.content ??
      body.text ??
      '';

    // تنظيف وحد أعلى للرسالة حتى لا يغرق البرومبت بمحتوى ضخم.
    const cleanText = normalizeUserInput(rawInput, 4000);

    if (!cleanText) {
      return NextResponse.json({ ok: false, error: 'نص الرسالة مطلوب' }, { status: 400 });
    }

    const foundAgents = await db.select().from(agents).where(eq(agents.id, agentId));
    const agent = foundAgents[0];
    if (!agent) {
      return NextResponse.json({ ok: false, error: 'الموظف غير موجود' }, { status: 404 });
    }

    const session = auth.session!;
    let actorAgentId: string | null = null;
    let actorRole: 'user' | 'agent' | 'system' = 'user';
    if (session.userType === 'agent') {
      actorAgentId = await requireCanonicalAgentId(session.userId);
      actorRole = 'agent';
    } else if (session.userType === 'system') {
      actorRole = 'system';
    }
    if (session.userType === 'agent' && actorAgentId !== agent.id) {
      return NextResponse.json({ ok: false, error: 'DIRECT_CHAT_ACCESS_FORBIDDEN' }, { status: 403 });
    }

    const now = new Date().toISOString();
    const activeDiscussionId = `disc-direct-${agent.id}`;
    if (body.discussionId && body.discussionId !== activeDiscussionId) {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_AGENT_MISMATCH' }, { status: 403 });
    }

    const existingDiscussion = await db
      .select()
      .from(discussions)
      .where(eq(discussions.id, activeDiscussionId))
      .limit(1);

    if (!existingDiscussion[0]) {
      await db.insert(discussions).values({
        id: activeDiscussionId,
        topic: `مباشر مع ${agent.name} (${agent.roleTitle})`,
        contextSource: 'saif_prompt',
        locationZone: agent.zone,
        status: 'open',
        currentPhase: 'proposal',
        initiatorId: agent.id,
        createdAt: now,
        updatedAt: now,
      }).onConflictDoNothing();
    }

    // Re-read after insert to handle concurrent first messages without a duplicate-key failure.
    const [confirmedDiscussion] = await db.select({
      id: discussions.id,
      initiatorId: discussions.initiatorId,
    }).from(discussions).where(eq(discussions.id, activeDiscussionId)).limit(1);
    if (!confirmedDiscussion || confirmedDiscussion.initiatorId !== agent.id) {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_AGENT_MISMATCH' }, { status: 403 });
    }

    // نجيب آخر 12 رسالة فقط (الأحدث أولاً ثم نعكسها) بدل تحميل السجل كله.
    const recentRows = await db
      .select()
      .from(messages)
      .where(eq(messages.discussionId, activeDiscussionId))
      .orderBy(desc(messages.createdAt), desc(messages.seq), desc(messages.id))
      .limit(12);
    const historyRows = [...recentRows].reverse();

    const userMessageId = generateId('msg');
    const humanMessage = await db.transaction(async (tx) => {
      const [sequence] = await tx.select({ maxSeq: max(messages.seq) })
        .from(messages)
        .where(eq(messages.discussionId, activeDiscussionId));
      const [inserted] = await tx.insert(messages).values({
        id: userMessageId,
        discussionId: activeDiscussionId,
        agentId: actorAgentId,
        role: actorRole,
        replyToMessageId: null,
        phase: 'proposal',
        stance: 'proposal',
        content: cleanText,
        risksFound: '[]',
        seq: (sequence?.maxSeq ?? 0) + 1,
        createdAt: now,
      }).returning();
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: actorAgentId,
        eventType: 'message_posted',
        zone: agent.zone,
        summary: `رسالة جديدة في المحادثة المباشرة مع ${agent.name}`,
        payloadJson: JSON.stringify({ discussionId: activeDiscussionId, messageId: userMessageId, role: actorRole }),
        correlationId: activeDiscussionId,
        createdAt: now,
      });
      await tx.update(discussions).set({ updatedAt: now }).where(eq(discussions.id, activeDiscussionId));
      return inserted;
    });

    const conversation = [
      ...historyRows.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: clipText(m.content, 1200),
      })),
      { role: 'user' as const, content: cleanText },
    ];

    let memoryContext = '';
    try {
      const memories = await retrieveAgentMemories(agent.id, cleanText, 5);
      memoryContext = formatMemoryContext(memories);
    } catch (error) {
      console.warn('[chat:memory] retrieval degraded safely', error);
    }

    let aiReply;
    try {
      aiReply = await generateForAgent(agent, conversation, { memoryContext });
    } catch (error) {
      console.error('[chat:post] generation failed', error);
      // حتى لو الموديل وقع أو الشبكة قطعت، المحادثة ما تتوقفش.
      aiReply = {
        content: buildFallbackReply(agent.name, 'offline'),
        modelUsed: 'fallback',
        usedFallback: false,
        degraded: true,
        reason: 'generation_failed',
      };
    }

    let replyContent = cleanReply(aiReply.content, { maxChars: 1600 });
    let degraded = Boolean(aiReply.degraded);
    let reason = aiReply.reason;

    if (isDegenerateReply(replyContent, cleanText)) {
      replyContent = buildFallbackReply(agent.name, 'weak');
      degraded = true;
      reason = reason ?? 'weak_output';
    }

    const replyTime = new Date().toISOString();
    const assistantMessageId = generateId('msg');
    const assistantMessage = await db.transaction(async (tx) => {
      const [sequence] = await tx.select({ maxSeq: max(messages.seq) })
        .from(messages)
        .where(eq(messages.discussionId, activeDiscussionId));
      const [inserted] = await tx.insert(messages).values({
        id: assistantMessageId,
        discussionId: activeDiscussionId,
        agentId: agent.id,
        role: 'assistant',
        replyToMessageId: userMessageId,
        phase: 'proposal',
        stance: 'analysis',
        content: replyContent,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        seq: (sequence?.maxSeq ?? 0) + 1,
        createdAt: replyTime,
      }).returning();
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: agent.id,
        eventType: 'message_posted',
        zone: agent.zone,
        summary: `${agent.name} رد على رسالة مباشرة عبر ${aiReply.modelUsed}${aiReply.usedFallback ? ' (Fallback)' : ''}${degraded ? ' (Degraded)' : ''}`,
        payloadJson: JSON.stringify({
          discussionId: activeDiscussionId,
          modelUsed: aiReply.modelUsed,
          usedFallback: aiReply.usedFallback,
          degraded,
          reason: reason ?? null,
        }),
        correlationId: activeDiscussionId,
        createdAt: replyTime,
      });
      await tx.update(discussions).set({ updatedAt: replyTime }).where(eq(discussions.id, activeDiscussionId));
      return inserted;
    });

    return NextResponse.json({
      ok: true,
      discussionId: activeDiscussionId,
      human: humanMessage,
      agent: {
        ...assistantMessage,
        agentName: agent.name,
        agentColor: agent.color,
        agentRoleCode: agent.roleCode,
      },
      reply: replyContent,
      modelUsed: aiReply.modelUsed,
      usedFallback: aiReply.usedFallback,
      degraded,
      reason: reason ?? null,
    });
  } catch (error) {
    console.error('[chat:post] unexpected error', error);
    return NextResponse.json(
      { ok: false, error: 'تعذر إكمال طلب المحادثة داخل الخادم', details: String(error) },
      { status: 500 }
    );
  }
}
export const POST = withApiMetrics(postAgentChat);
