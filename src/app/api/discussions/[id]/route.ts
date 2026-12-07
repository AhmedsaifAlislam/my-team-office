import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { discussionMessages, discussions, agents } from '@/db/schema';
import { eq, asc, and } from 'drizzle-orm';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { hasSessionCapability } from '@/lib/governance/capabilities';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await params;
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'discussions.read', `discussions/${id}`))) {
      return NextResponse.json({ error: 'DISCUSSION_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const [discussion] = await db.select().from(discussions).where(eq(discussions.id, id)).limit(1);
    if (!discussion) return NextResponse.json({ error: 'Discussion not found' }, { status: 404 });

    if (session.userType !== 'owner' && session.userType !== 'system') {
      const canonicalAgentId = await requireCanonicalAgentId(session.userId);
      const [participation] = await db.select({ id: discussionMessages.id })
        .from(discussionMessages)
        .where(and(
          eq(discussionMessages.discussionId, id),
          eq(discussionMessages.agentId, canonicalAgentId),
        ))
        .limit(1);
      const isParticipant = discussion.initiatorId === canonicalAgentId || Boolean(participation);
      if (!isParticipant) return NextResponse.json({ error: 'Discussion access forbidden' }, { status: 403 });
    }

    const messages = await db
      .select({
        id: discussionMessages.id,
        discussionId: discussionMessages.discussionId,
        agentId: discussionMessages.agentId,
        role: discussionMessages.role,
        content: discussionMessages.content,
        seq: discussionMessages.seq,
        createdAt: discussionMessages.createdAt,
        agentName: agents.name,
        agentColor: agents.color,
        agentRoleCode: agents.roleCode,
      })
      .from(discussionMessages)
      .leftJoin(agents, eq(discussionMessages.agentId, agents.id))
      .where(eq(discussionMessages.discussionId, id))
      .orderBy(asc(discussionMessages.createdAt), asc(discussionMessages.seq), asc(discussionMessages.id));

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('Get discussion messages error:', error);
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
  }
}