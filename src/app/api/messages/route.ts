import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { db, getChannelById, getMessagesByChannel } from "@/db";
import { activityEvents, channelsV2, messagesV2 } from "@/db/schema";
import { eq, max } from "drizzle-orm";
import { generateId } from "@/lib/utils";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

async function gETHandler(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const channelId = req.nextUrl.searchParams.get("channelId") || "team";
    if (!(await hasSessionCapability(session, 'chat.read', `channels/${channelId}`))) {
      return NextResponse.json({ ok: false, error: 'CHAT_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const requested = Number(req.nextUrl.searchParams.get("limit") || 60);
    const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, requested)) : 60;
    const channel = await getChannelById(channelId);

    // The team stream is intentionally readable by every authenticated
    // workforce member; a missing team channel is an empty stream.
    if (!channel && channelId === "team") {
      return NextResponse.json({ ok: true, messages: [] });
    }
    if (!channel) {
      return NextResponse.json({ ok: false, error: "CHANNEL_NOT_FOUND" }, { status: 404 });
    }

    const privilegedReader = session.userType === "owner" || session.userType === "system";
    const isTeamChannel = channel.type === "team" || channel.id === "team";
    if (!privilegedReader && !isTeamChannel) {
      let participants: string[] = [];
      try {
        const parsed = JSON.parse(channel.participantIds || "[]");
        if (Array.isArray(parsed)) participants = parsed.filter((item): item is string => typeof item === "string");
      } catch {
        return NextResponse.json({ ok: false, error: "INVALID_CHANNEL_MEMBERSHIP" }, { status: 403 });
      }

      const canonicalUserId = session.userType === "agent"
        ? await requireCanonicalAgentId(session.userId)
        : session.userId;
      const canonicalParticipants = await Promise.all(
        participants.map(async (participant) => {
          try { return await requireCanonicalAgentId(participant); }
          catch { return participant; }
        }),
      );
      if (!canonicalParticipants.includes(canonicalUserId)) {
        return NextResponse.json({ ok: false, error: "CHANNEL_ACCESS_FORBIDDEN" }, { status: 403 });
      }
    }

    const messages = await getMessagesByChannel(channelId, limit);
    return NextResponse.json({ ok: true, messages: messages.reverse() });
  } catch (error) {
    console.error("GET /api/messages error:", error);
    return NextResponse.json({ ok: false, error: "Unable to load channel messages" }, { status: 500 });
  }
}

async function pOSTHandler(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as { channelId?: unknown; content?: unknown };
    const channelId = typeof body.channelId === 'string' && body.channelId.trim()
      ? body.channelId.trim()
      : 'team';
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content) return NextResponse.json({ ok: false, error: 'MESSAGE_REQUIRED' }, { status: 400 });
    if (content.length > 4000) return NextResponse.json({ ok: false, error: 'MESSAGE_TOO_LONG', maxLength: 4000 }, { status: 400 });

    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'chat.respond', `channels/${channelId}`))) {
      return NextResponse.json({ ok: false, error: 'CHAT_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    let senderType: 'human' | 'agent' | 'system' = 'human';
    let senderId: string | null = null;
    if (session.userType === 'agent') {
      senderType = 'agent';
      senderId = await requireCanonicalAgentId(session.userId);
    } else if (session.userType === 'system') {
      senderType = 'system';
    } else {
      senderId = session.userId;
    }

    let channel = await getChannelById(channelId);
    if (!channel && channelId === 'team') {
      const now = new Date().toISOString();
      await db.insert(channelsV2).values({
        id: 'team',
        type: 'team',
        name: 'الفريق',
        participantIds: '[]',
        createdAt: now,
      }).onConflictDoNothing();
      channel = await getChannelById(channelId);
    }
    if (!channel) return NextResponse.json({ ok: false, error: 'CHANNEL_NOT_FOUND' }, { status: 404 });

    const privileged = session.userType === 'owner' || session.userType === 'system';
    const isTeamChannel = channel.type === 'team' || channel.id === 'team';
    if (!privileged && !isTeamChannel) {
      let participants: string[];
      try {
        const parsed = JSON.parse(channel.participantIds || '[]');
        if (!Array.isArray(parsed)) throw new Error('invalid participants');
        participants = parsed.filter((item): item is string => typeof item === 'string');
      } catch {
        return NextResponse.json({ ok: false, error: 'INVALID_CHANNEL_MEMBERSHIP' }, { status: 403 });
      }
      const canonicalParticipants = await Promise.all(participants.map(async (participant) => {
        try { return await requireCanonicalAgentId(participant); }
        catch { return participant; }
      }));
      const actorId = senderId ?? session.userId;
      if (!canonicalParticipants.includes(actorId)) {
        return NextResponse.json({ ok: false, error: 'CHANNEL_ACCESS_FORBIDDEN' }, { status: 403 });
      }
    }

    const now = new Date().toISOString();
    const messageId = generateId('msg');
    const message = await db.transaction(async (tx) => {
      const [sequence] = await tx.select({ maxSeq: max(messagesV2.seq) })
        .from(messagesV2)
        .where(eq(messagesV2.channelId, channelId));
      const [inserted] = await tx.insert(messagesV2).values({
        id: messageId,
        channelId,
        senderType,
        senderId,
        content,
        meta: null,
        seq: (sequence?.maxSeq ?? 0) + 1,
        createdAt: now,
      }).returning();
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: senderType === 'agent' ? senderId : null,
        eventType: 'message_posted',
        zone: 'chat',
        summary: 'رسالة جديدة في قناة الفريق',
        payloadJson: JSON.stringify({ channelId, messageId, senderType }),
        correlationId: channelId,
        createdAt: now,
      });
      return inserted;
    });

    return NextResponse.json({ ok: true, message }, { status: 201 });
  } catch (error) {
    console.error('POST /api/messages error:', error);
    return NextResponse.json({ ok: false, error: 'Unable to send channel message' }, { status: 500 });
  }
}


export const GET = withApiMetrics(gETHandler);
export const POST = withApiMetrics(pOSTHandler);
