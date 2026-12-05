import { NextRequest, NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, channelsV2, messagesV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { generateForAgent } from '@/lib/ai/router';
import { buildFallbackReply, cleanReply, clipText, isDegenerateReply, normalizeUserInput } from '@/lib/ai/guardrails';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { getAgentProjectIds, retrieveAgentMemories } from '@/lib/memory/service';

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const channelId = typeof body.channelId === 'string' ? body.channelId : 'team';
    if (channelId !== 'team') {
      return NextResponse.json({ ok: false, error: 'UNSUPPORTED_CHANNEL_WRITE' }, { status: 400 });
    }

    const targetId = typeof body.agentId === 'string' ? body.agentId : '';
    if (!targetId) return NextResponse.json({ ok: false, error: 'AGENT_ID_REQUIRED' }, { status: 400 });
    const targetAgentId = await requireCanonicalAgentId(targetId);
    const [agent] = await db.select().from(agents).where(eq(agents.id, targetAgentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: 'AGENT_NOT_FOUND' }, { status: 404 });

    const cleanText = normalizeUserInput(body.message, 4000);
    if (!cleanText) return NextResponse.json({ ok: false, error: 'MESSAGE_REQUIRED' }, { status: 400 });

    const session = auth.session!;
    const actorAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const senderType = session.userType === 'agent'
      ? 'agent'
      : session.userType === 'system'
        ? 'system'
        : 'human';
    const senderId = actorAgentId ?? session.userId;
    const clientMessageId = typeof body.clientMessageId === 'string' &&
      /^[A-Za-z0-9_-]{8,128}$/.test(body.clientMessageId)
      ? body.clientMessageId
      : generateId('client');
    const actorKey = session.userId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48);
    const humanId = `team-user-${actorKey}-${targetAgentId}-${clientMessageId}`;
    const agentMessageId = `team-agent-${actorKey}-${targetAgentId}-${clientMessageId}`;

    const now = new Date().toISOString();
    const [existingChannel] = await db.select().from(channelsV2).where(eq(channelsV2.id, 'team')).limit(1);
    if (!existingChannel) {
      const allAgents = await db.select({ id: agents.id }).from(agents);
      await db.insert(channelsV2).values({
        id: 'team',
        type: 'team',
        name: 'الفريق',
        participantIds: JSON.stringify(allAgents.map((item) => item.id)),
        createdAt: now,
      }).onConflictDoNothing();
    } else if (existingChannel.type !== 'team') {
      return NextResponse.json({ ok: false, error: 'TEAM_CHANNEL_CONFIGURATION_INVALID' }, { status: 409 });
    }

    let [human] = await db.select().from(messagesV2).where(eq(messagesV2.id, humanId)).limit(1);
    if (human && (human.content !== cleanText || human.senderId !== senderId)) {
      return NextResponse.json({ ok: false, error: 'IDEMPOTENCY_KEY_REUSED' }, { status: 409 });
    }

    if (!human) {
      const inserted = await db.transaction(async (tx) => {
        const [created] = await tx.insert(messagesV2).values({
          id: humanId,
          channelId: 'team',
          senderType,
          senderId,
          content: cleanText,
          meta: JSON.stringify({ clientMessageId }),
          createdAt: now,
        }).onConflictDoNothing().returning();

        if (created) {
          await tx.insert(activityEvents).values({
            id: generateId('evt'),
            agentId: actorAgentId,
            eventType: 'message_posted',
            zone: 'chat',
            summary: 'رسالة جديدة في محادثة الفريق',
            payloadJson: JSON.stringify({ channelId: 'team', messageId: humanId }),
            createdAt: now,
          });
        }
        return created ?? null;
      });
      human = inserted ?? (await db.select().from(messagesV2).where(eq(messagesV2.id, humanId)).limit(1))[0];
    }

    let [existingAgentMessage] = await db.select().from(messagesV2).where(eq(messagesV2.id, agentMessageId)).limit(1);
    if (existingAgentMessage) {
      return NextResponse.json({ ok: true, human, agent: existingAgentMessage, duplicate: true });
    }

    const recentRows = await db.select().from(messagesV2)
      .where(eq(messagesV2.channelId, 'team'))
      .orderBy(desc(messagesV2.createdAt), desc(messagesV2.id))
      .limit(12);
    const history = [...recentRows].reverse()
      .filter((message) => message.id !== humanId)
      .slice(-8)
      .map((message) => ({
        role: message.senderType === 'human' ? 'user' as const : 'assistant' as const,
        content: clipText(message.content, 1200),
      }));

    let aiReply;
    let memoryContext = '';
    try {
      const projectIds = await getAgentProjectIds(agent.id);
      memoryContext = (await retrieveAgentMemories({ agentId: agent.id, isOwner: false, projectIds }, cleanText)).context;
    } catch (memoryError) {
      console.warn('[messages:team] memory retrieval degraded', memoryError);
    }

    try {
      aiReply = await generateForAgent({ ...agent, memoryContext }, [...history, { role: 'user' as const, content: cleanText }]);
    } catch (error) {
      console.error('[messages:team] generation failed', error);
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
    existingAgentMessage = await db.transaction(async (tx) => {
      const [createdAgentMessage] = await tx.insert(messagesV2).values({
        id: agentMessageId,
        channelId: 'team',
        senderType: 'agent',
        senderId: agent.id,
        content: replyContent,
        meta: JSON.stringify({
          replyToMessageId: humanId,
          modelUsed: aiReply.modelUsed,
          usedFallback: aiReply.usedFallback,
          degraded,
          reason: reason ?? null,
        }),
        createdAt: replyTime,
      }).onConflictDoNothing().returning();

      const persisted = createdAgentMessage ??
        (await tx.select().from(messagesV2).where(eq(messagesV2.id, agentMessageId)).limit(1))[0];

      if (createdAgentMessage) {
        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId: agent.id,
          eventType: 'agent_replied',
          zone: 'chat',
          summary: `${agent.name} رد في محادثة الفريق`,
          payloadJson: JSON.stringify({
            channelId: 'team',
            messageId: agentMessageId,
            modelUsed: aiReply.modelUsed,
            degraded,
          }),
          createdAt: replyTime,
        });
      }
      return persisted;
    });

    return NextResponse.json({
      ok: true,
      human,
      agent: existingAgentMessage,
      modelUsed: aiReply.modelUsed,
      usedFallback: aiReply.usedFallback,
      degraded,
      reason: reason ?? null,
    });
  } catch (error) {
    console.error('[messages:team] request failed', error);
    return NextResponse.json({ ok: false, error: 'TEAM_MESSAGE_FAILED' }, { status: 500 });
  }
}
