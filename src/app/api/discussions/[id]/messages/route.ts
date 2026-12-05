import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { discussionMessages, discussions, agents, activityEvents } from '@/db/schema';
import { eq, desc, max, and } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({})) as { content?: unknown };
    const content = typeof body.content === 'string' ? body.content : '';
    const session = auth.session!;
    if (session.userType !== 'owner' && session.userType !== 'system' && session.userType !== 'agent') {
      return NextResponse.json({ error: 'Discussion access forbidden' }, { status: 403 });
    }
    let agentId: string | null = null;
    let role: 'user' | 'agent' | 'system' = 'user';
    if (session.userType === 'agent') {
      agentId = await requireCanonicalAgentId(session.userId);
      role = 'agent';
    } else if (session.userType === 'system') {
      role = 'system';
    }

    if (!content || !content.trim()) {
      return NextResponse.json({ error: 'Content is required' }, { status: 400 });
    }
    if (content.trim().length > 10000) {
      return NextResponse.json({ error: 'MESSAGE_TOO_LONG', maxLength: 10000 }, { status: 400 });
    }

    // Check discussion exists
    const discussion = await db.select().from(discussions).where(eq(discussions.id, id)).limit(1);
    if (!discussion.length) {
      return NextResponse.json({ error: 'Discussion not found' }, { status: 404 });
    }

    if (session.userType !== 'owner' && session.userType !== 'system') {
      const isInitiator = discussion[0].initiatorId === agentId;
      const [participation] = await db.select({ id: discussionMessages.id })
        .from(discussionMessages)
        .where(and(
          eq(discussionMessages.discussionId, id),
          eq(discussionMessages.agentId, agentId),
        ))
        .limit(1);
      if (!isInitiator && !participation) {
        return NextResponse.json({ error: 'Discussion access forbidden' }, { status: 403 });
      }
    }

    const now = new Date().toISOString();
    const message = await db.transaction(async (tx) => {
      const seqResult = await tx.select({ maxSeq: max(discussionMessages.seq) })
        .from(discussionMessages)
        .where(eq(discussionMessages.discussionId, id));
      const nextSeq = (seqResult[0]?.maxSeq ?? 0) + 1;
      const discPhase = discussion[0].currentPhase ?? 'proposal';

      const [created] = await tx.insert(discussionMessages).values({
        id: generateId('msg'),
        discussionId: id,
        agentId,
        role,
        content: content.trim(),
        seq: nextSeq,
        phase: discPhase,
        stance: 'analysis',
        risksFound: '[]',
        replyToMessageId: null,
        createdAt: now,
      }).returning();

      await tx.update(discussions).set({ updatedAt: now }).where(eq(discussions.id, id));
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId,
        eventType: 'message_posted',
        zone: discussion[0].locationZone,
        summary: 'تم إرسال رسالة في نقاش',
        payloadJson: JSON.stringify({ discussionId: id, messageId: created.id, role }),
        createdAt: now,
      });
      return created;
    });

    let agentInfo = null;
    if (agentId) {
      const agent = await db.select({ name: agents.name, color: agents.color, roleCode: agents.roleCode })
        .from(agents)
        .where(eq(agents.id, agentId))
        .limit(1);
      agentInfo = agent[0] ?? null;
    }

    return NextResponse.json({
      message: {
        ...message,
        agent: agentInfo,
      },
    });
  } catch (error) {
    console.error('Create discussion message error:', error);
    return NextResponse.json({ error: 'Failed to create message' }, { status: 500 });
  }
}