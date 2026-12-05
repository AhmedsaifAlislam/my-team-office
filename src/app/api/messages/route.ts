import { NextRequest, NextResponse } from "next/server";
import { getChannelById, getMessagesByChannel } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const channelId = req.nextUrl.searchParams.get("channelId") || "team";
    const requested = Number(req.nextUrl.searchParams.get("limit") || 60);
    const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, Math.floor(requested))) : 60;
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
      if (session.userType !== 'agent') {
        return NextResponse.json({ ok: false, error: 'CHANNEL_ACCESS_FORBIDDEN' }, { status: 403 });
      }
      let participants: string[] = [];
      try {
        const parsed: unknown = JSON.parse(channel.participantIds || "[]");
        if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== "string")) {
          return NextResponse.json({ ok: false, error: "INVALID_CHANNEL_MEMBERSHIP" }, { status: 403 });
        }
        participants = parsed;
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

    // The storage helper returns newest-first for efficient LIMIT queries; the chat UI consumes chronological order.
    const messages = await getMessagesByChannel(channelId, limit);
    return NextResponse.json({ ok: true, messages: [...messages].reverse() });
  } catch (error) {
    console.error("GET /api/messages error:", error);
    return NextResponse.json({ ok: false, error: "Unable to load channel messages" }, { status: 500 });
  }
}
