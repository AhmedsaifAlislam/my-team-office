import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { discussionMessages, agents } from '@/db/schema';
import { eq, asc, and } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await params;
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
      .orderBy(asc(discussionMessages.createdAt), asc(discussionMessages.id));

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('Get discussion messages error:', error);
    return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
  }
}