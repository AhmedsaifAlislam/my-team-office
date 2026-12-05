import { NextResponse } from 'next/server';
import { desc, eq, max } from 'drizzle-orm';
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

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id: requestedAgentId } = await context.params;
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const rawInput = body.prompt ?? body.message ?? body.content ?? body.text ?? '';
    const cleanText = normalizeUserInput(rawInput, 4000);
    if (!cleanText) {
      return NextResponse.json({ ok: false, error: 'نص الرسالة مطلوب' }, { status: 400 });
    }

    const agentId = await requireCanonicalAgentId(requestedAgentId);
    const [agent] = await db.select().from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: 'الموظف غير موجود' }, { status: 404 });

    const session = auth.session!;
    let actorAgentId: string | null = null;
    let actorRole: 'user' | 'agent' | 'system' = 'user';
    if (session.userType === 'agent') {
      actorAgentId = await requireCanonicalAgentId(session.userId);
      actorRole = 'agent';
    } else if (session.userType === 'system') {
      actorRole = 'system';
    }

    const activeDiscussionId = `disc-direct-${agent.id}`;
    if (body.discussionId && body.discussionId !== activeDiscussionId) {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_AGENT_MISMATCH' }, { status: 403 });
    }

    const existingDiscussion = await db.select().from(discussions)
      .where(eq(discussions.id, activeDiscussionId)).limit(1);
    const now = new Date().toISOString();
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
    } else if (existingDiscussion[0].initiatorId !== agent.id) {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_AGENT_MISMATCH' }, { status: 403 });
    }

    const clientMessageId = typeof body.clientMessageId === 'string' &&
      /^[A-Za-z0-9_-]{8,128}$/.test(body.clientMessageId)
      ? body.clientMessageId
      : generateId('client');
    const actorKey = session.userId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48);
    const userMessageId = `direct-user-${actorKey}-${agent.id}-${clientMessageId}`;
    const assistantMessageId = `direct-agent-${actorKey}-${agent.id}-${clientMessageId}`;

    let [human] = await db.select().from(messages).where(eq(messages.id, userMessageId)).limit(1);
    if (human && (human.content !== cleanText || human.agentId !== actorAgentId)) {
      return NextResponse.json({ ok: false, error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
    }

    let [existingAssistant] = await db.select().from(messages)
      .where(eq(messages.id, assistantMessageId)).limit(1);
    if (existingAssistant) {
      return NextResponse.json({
        ok: true,
        discussionId: activeDiscussionId,
        human,
        agent: {
          ...existingAssistant,
          agentName: agent.name,
          agentColor: agent.color,
          agentRoleCode: agent.roleCode,
        },
        reply: existingAssistant.content,
        duplicate: true,
      });
    }

    const recentRows = await db.select().from(messages)
      .where(eq(messages.discussionId, activeDiscussionId))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(12);
    const historyRows = [...recentRows].reverse().filter((message) => message.id !== userMessageId);

    if (!human) {
      const seqResult = await db.select({ maxSeq: max(messages.seq) })
        .from(messages).where(eq(messages.discussionId, activeDiscussionId));
      const nextSeq = (seqResult[0]?.maxSeq ?? 0) + 1;
      const [createdHuman] = await db.insert(messages).values({
        id: userMessageId,
        discussionId: activeDiscussionId,
        agentId: actorAgentId,
        role: actorRole,
        replyToMessageId: null,
        phase: 'proposal',
        stance: 'proposal',
        content: cleanText,
        risksFound: '[]',
        seq: nextSeq,
        createdAt: now,
      }).onConflictDoNothing().returning();
      human = createdHuman ?? (await db.select().from(messages).where(eq(messages.id, userMessageId)).limit(1))[0];
    }

    const conversation = [
      ...historyRows.slice(-8).map((message) => ({
        role: message.role === 'assistant' ? 'assistant' as const : 'user' as const,
        content: clipText(message.content, 1200),
      })),
      { role: 'user' as const, content: cleanText },
    ];

    let aiReply;
    let memoryContext = '';
    try {
      const projectIds = await getAgentProjectIds(agent.id);
      memoryContext = (await retrieveAgentMemories({ agentId: agent.id, isOwner: false, projectIds }, cleanText)).context;
    } catch (memoryError) {
      console.warn('[chat] memory retrieval degraded', memoryError);
    }

    try {
      aiReply = await generateForAgent({ ...agent, memoryContext }, conversation);
    } catch (error) {
      console.error('[chat:post] generation failed', error);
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
    const assistantSeq = (human?.seq ?? 0) + 1;
    existingAssistant = await db.transaction(async (tx) => {
      const [createdAssistant] = await tx.insert(messages).values({
        id: assistantMessageId,
        discussionId: activeDiscussionId,
        agentId: agent.id,
        role: 'assistant',
        replyToMessageId: userMessageId,
        phase: 'proposal',
        stance: 'analysis',
        content: replyContent,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        seq: assistantSeq,
        createdAt: replyTime,
      }).onConflictDoNothing().returning();

      const persisted = createdAssistant ??
        (await tx.select().from(messages).where(eq(messages.id, assistantMessageId)).limit(1))[0];
      await tx.update(discussions).set({ updatedAt: replyTime }).where(eq(discussions.id, activeDiscussionId));

      if (createdAssistant) {
        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId: agent.id,
          eventType: 'message_posted',
          zone: agent.zone,
          summary: `${agent.name} رد على رسالة مباشرة عبر ${aiReply.modelUsed}${aiReply.usedFallback ? ' (Fallback)' : ''}${degraded ? ' (Degraded)' : ''}`,
          payloadJson: JSON.stringify({
            discussionId: activeDiscussionId,
            messageId: assistantMessageId,
            modelUsed: aiReply.modelUsed,
            usedFallback: aiReply.usedFallback,
            degraded,
            reason: reason ?? null,
          }),
          createdAt: replyTime,
        });
      }
      return persisted;
    });

    return NextResponse.json({
      ok: true,
      discussionId: activeDiscussionId,
      human,
      agent: {
        ...existingAssistant,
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
