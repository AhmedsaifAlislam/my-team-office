import { NextResponse } from 'next/server';
import { eq, desc, max } from 'drizzle-orm';
import { db } from '@/db';
import { agents, discussions, discussionMessages as messages, activityEvents, channelsV2, messagesV2 } from '@/db/schema';
import { generateForAgent } from '@/lib/ai/router';
import {
  buildFallbackReply,
  cleanReply,
  clipText,
  isDegenerateReply,
  normalizeUserInput,
} from '@/lib/ai/guardrails';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId, agentHasPermission } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { getAgentProjectIds, retrieveAgentMemories } from '@/lib/memory/service';

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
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

    // Team/private channel messages use the canonical channel store, not the
    // per-agent direct-discussion thread.
    if (typeof body.channelId === 'string' && body.channelId.trim()) {
      const channelId = body.channelId.trim();
      let [channel] = await db.select().from(channelsV2).where(eq(channelsV2.id, channelId)).limit(1);

      if (!channel && channelId === 'team') {
        await db.insert(channelsV2).values({
          id: 'team',
          type: 'team',
          name: 'الفريق',
          participantIds: '[]',
          createdAt: new Date().toISOString(),
        }).onConflictDoNothing();
        [channel] = await db.select().from(channelsV2).where(eq(channelsV2.id, channelId)).limit(1);
      }
      if (!channel) return NextResponse.json({ ok: false, error: 'CHANNEL_NOT_FOUND' }, { status: 404 });

      const isTeamChannel = channel.type === 'team' || channel.id === 'team';
      if (!isTeamChannel) {
        let participantIds: string[];
        try {
          const parsed = JSON.parse(channel.participantIds || '[]');
          if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== 'string')) throw new Error('invalid participants');
          participantIds = parsed;
        } catch {
          return NextResponse.json({ ok: false, error: 'INVALID_CHANNEL_MEMBERSHIP' }, { status: 403 });
        }
        const canonicalParticipants = await Promise.all(participantIds.map(async (participant) => {
          try { return await requireCanonicalAgentId(participant); }
          catch { return participant; }
        }));
        if (!canonicalParticipants.includes(agent.id)) {
          return NextResponse.json({ ok: false, error: 'RESPONDING_AGENT_NOT_IN_CHANNEL' }, { status: 403 });
        }
        if (session.userType !== 'owner' && session.userType !== 'system') {
          if (session.userType !== 'agent' || !actorAgentId || !canonicalParticipants.includes(actorAgentId)) {
            return NextResponse.json({ ok: false, error: 'CHANNEL_ACCESS_FORBIDDEN' }, { status: 403 });
          }
        }
      }

      const recentChannelRows = await db.select().from(messagesV2)
        .where(eq(messagesV2.channelId, channelId))
        .orderBy(desc(messagesV2.createdAt), desc(messagesV2.id))
        .limit(12);
      const channelConversation = [...recentChannelRows].reverse().map((item) => ({
        role: item.senderType === 'agent' ? 'assistant' as const : 'user' as const,
        content: clipText(item.content, 1200),
      }));
      channelConversation.push({ role: 'user' as const, content: cleanText });

      let channelReply;
      try {
        let memoryContext = '';
        try {
          const [projectIds, canManageShared] = await Promise.all([
            getAgentProjectIds(agent.id),
            agentHasPermission(agent.id, Permission.CAN_MANAGE_AGENTS),
          ]);
          memoryContext = (await retrieveAgentMemories({ agentId: agent.id, isOwner: false, canManageShared, projectIds }, cleanText)).context;
        } catch (memoryError) {
          console.warn('[chat:channel] memory retrieval degraded', memoryError);
        }
        channelReply = await generateForAgent({ ...agent, memoryContext }, channelConversation);
      } catch (error) {
        console.error('[chat:channel] generation failed', error);
        channelReply = {
          content: buildFallbackReply(agent.name, 'offline'),
          modelUsed: 'fallback',
          usedFallback: false,
          degraded: true,
          reason: 'generation_failed',
        };
      }

      let channelReplyText = cleanReply(channelReply.content, { maxChars: 1600 });
      let channelDegraded = Boolean(channelReply.degraded);
      let channelReason = channelReply.reason;
      if (isDegenerateReply(channelReplyText, cleanText)) {
        channelReplyText = buildFallbackReply(agent.name, 'weak');
        channelDegraded = true;
        channelReason = channelReason ?? 'weak_output';
      }

      const userTime = new Date().toISOString();
      const replyTime = new Date(Date.now() + 1).toISOString();
      const humanId = generateId('msg');
      const assistantId = generateId('msg');
      const humanMessage = {
        id: humanId,
        channelId,
        senderType: actorRole === 'user' ? 'human' as const : actorRole,
        senderId: actorAgentId,
        content: cleanText,
        meta: null,
        createdAt: userTime,
      };
      const assistantMessage = {
        id: assistantId,
        channelId,
        senderType: 'agent' as const,
        senderId: agent.id,
        content: channelReplyText,
        meta: JSON.stringify({
          modelUsed: channelReply.modelUsed,
          usedFallback: channelReply.usedFallback,
          degraded: channelDegraded,
          reason: channelReason ?? null,
        }),
        createdAt: replyTime,
      };

      await db.transaction(async (tx) => {
        await tx.insert(messagesV2).values(humanMessage);
        await tx.insert(messagesV2).values(assistantMessage);
        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId: agent.id,
          eventType: 'message_posted',
          zone: agent.zone,
          summary: `${agent.name} رد في قناة ${channel.name || channel.id}`,
          payloadJson: JSON.stringify({
            channelId,
            humanMessageId: humanId,
            assistantMessageId: assistantId,
            modelUsed: channelReply.modelUsed,
            degraded: channelDegraded,
          }),
          createdAt: replyTime,
        });
      });

      return NextResponse.json({
        ok: true,
        channelId,
        human: humanMessage,
        agent: assistantMessage,
        reply: channelReplyText,
        modelUsed: channelReply.modelUsed,
        usedFallback: channelReply.usedFallback,
        degraded: channelDegraded,
        reason: channelReason ?? null,
      });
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
    } else if (existingDiscussion[0].initiatorId !== agent.id) {
      return NextResponse.json({ ok: false, error: 'DISCUSSION_AGENT_MISMATCH' }, { status: 403 });
    }

    // نجيب آخر 12 رسالة فقط (الأحدث أولاً ثم نعكسها) بدل تحميل السجل كله.
    const recentRows = await db
      .select()
      .from(messages)
      .where(eq(messages.discussionId, activeDiscussionId))
      .orderBy(desc(messages.createdAt), desc(messages.id))
      .limit(12);
    const historyRows = [...recentRows].reverse();

    const userMessageId = generateId('msg');

    const conversation = [
      ...historyRows.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: clipText(m.content, 1200),
      })),
      { role: 'user' as const, content: cleanText },
    ];

    let aiReply;
    try {
      let memoryContext = '';
      try {
        const projectIds = await getAgentProjectIds(agent.id);
        memoryContext = (await retrieveAgentMemories({ agentId: agent.id, isOwner: false, projectIds }, cleanText)).context;
      } catch (memoryError) {
        console.warn('[chat] memory retrieval degraded', memoryError);
      }
      aiReply = await generateForAgent({ ...agent, memoryContext }, conversation);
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
    const persisted = await db.transaction(async (tx) => {
      const sequenceResult = await tx.select({ maxSeq: max(messages.seq) })
        .from(messages)
        .where(eq(messages.discussionId, activeDiscussionId));
      const humanSeq = (sequenceResult[0]?.maxSeq ?? 0) + 1;
      const assistantSeq = humanSeq + 1;

      const [human] = await tx.insert(messages).values({
        id: userMessageId,
        discussionId: activeDiscussionId,
        agentId: actorAgentId,
        role: actorRole,
        seq: humanSeq,
        replyToMessageId: null,
        phase: 'proposal',
        stance: 'proposal',
        content: cleanText,
        risksFound: '[]',
        createdAt: now,
      }).returning();

      const [assistant] = await tx.insert(messages).values({
        id: assistantMessageId,
        discussionId: activeDiscussionId,
        agentId: agent.id,
        role: 'assistant',
        seq: assistantSeq,
        replyToMessageId: userMessageId,
        phase: 'proposal',
        stance: 'analysis',
        content: replyContent,
        risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
        createdAt: replyTime,
      }).returning();

      await tx.update(discussions).set({ updatedAt: replyTime }).where(eq(discussions.id, activeDiscussionId));
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: agent.id,
        eventType: 'message_posted',
        zone: agent.zone,
        summary: `${agent.name} رد على رسالة مباشرة عبر ${aiReply.modelUsed}${aiReply.usedFallback ? ' (Fallback)' : ''}${degraded ? ' (Degraded)' : ''}`,
        payloadJson: JSON.stringify({
          discussionId: activeDiscussionId,
          userMessageId,
          assistantMessageId,
          modelUsed: aiReply.modelUsed,
          usedFallback: aiReply.usedFallback,
          degraded,
          reason: reason ?? null,
        }),
        createdAt: replyTime,
      });
      return { human, assistant };
    });

    return NextResponse.json({
      ok: true,
      discussionId: activeDiscussionId,
      human: {
        id: userMessageId,
        discussionId: activeDiscussionId,
        agentId: actorAgentId,
        role: actorRole,
        content: cleanText,
        seq: persisted.human.seq,
        createdAt: now,
      },
      agent: {
        id: assistantMessageId,
        discussionId: activeDiscussionId,
        agentId: agent.id,
        role: 'assistant',
        content: replyContent,
        seq: persisted.assistant.seq,
        createdAt: replyTime,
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