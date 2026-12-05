import { NextResponse } from 'next/server';
import { eq, desc } from 'drizzle-orm';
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
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';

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
      });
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

    const userMessageId = `msg-u-${Date.now()}`;
    await db.insert(messages).values({
      id: userMessageId,
      discussionId: activeDiscussionId,
      agentId: actorAgentId,
      role: actorRole,
      replyToMessageId: null,
      phase: 'proposal',
      stance: 'proposal',
      content: cleanText,
      risksFound: '[]',
      createdAt: now,
    });

    const conversation = [
      ...historyRows.slice(-8).map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: clipText(m.content, 1200),
      })),
      { role: 'user' as const, content: cleanText },
    ];

    let aiReply;
    try {
      aiReply = await generateForAgent(agent, conversation);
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
    const assistantMessageId = `msg-a-${Date.now() + 1}`;

    await db.insert(messages).values({
      id: assistantMessageId,
      discussionId: activeDiscussionId,
      agentId: agent.id,
      role: 'assistant',
      replyToMessageId: userMessageId,
      phase: 'proposal',
      stance: 'analysis',
      content: replyContent,
      risksFound: JSON.stringify(degraded ? ['رد احتياطي'] : []),
      createdAt: replyTime,
    });

    await db.insert(activityEvents).values({
      id: `evt-${Date.now() + 2}`,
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
      createdAt: replyTime,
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
        seq: 0,
        createdAt: now,
      },
      agent: {
        id: assistantMessageId,
        discussionId: activeDiscussionId,
        agentId: agent.id,
        role: 'assistant',
        content: replyContent,
        seq: 0,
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