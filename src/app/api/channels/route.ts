import { NextRequest, NextResponse } from 'next/server';
import { asc } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agents, channelsV2 } from '@/db/schema';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';

async function canonicalParticipants(raw: unknown): Promise<string[] | null> {
  if (!Array.isArray(raw) || raw.some((value) => typeof value !== 'string' || !value.trim())) return null;
  const canonical = await Promise.all(raw.map(async (value) => {
    try { return await requireCanonicalAgentId((value as string).trim()); }
    catch { return null; }
  }));
  if (canonical.some((value) => !value)) return null;
  return [...new Set(canonical as string[])];
}

function parseParticipants(value: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(value || '[]');
    if (!Array.isArray(parsed) || parsed.some((item) => typeof item !== 'string')) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const allChannels = await db.select().from(channelsV2).orderBy(asc(channelsV2.createdAt));
    if (session.userType === 'owner' || session.userType === 'system') {
      return NextResponse.json({ ok: true, channels: allChannels, canCreateChannels: true });
    }
    if (session.userType !== 'agent') {
      return NextResponse.json({ ok: false, error: 'CHANNEL_ACCESS_FORBIDDEN' }, { status: 403 });
    }

    const agentId = await requireCanonicalAgentId(session.userId);
    const visibleChannels = await Promise.all(allChannels.map(async (channel) => {
      if (channel.type === 'team' || channel.id === 'team') return channel;
      const participants = parseParticipants(channel.participantIds);
      if (!participants) return null;
      const canonical = await Promise.all(participants.map(async (participant) => {
        try { return await requireCanonicalAgentId(participant); }
        catch { return participant; }
      }));
      if (!canonical.includes(agentId)) return null;
      return { ...channel, participantIds: JSON.stringify([...new Set(canonical)]) };
    }));
    const visible = visibleChannels.filter((channel): channel is NonNullable<typeof channel> => channel !== null);
    return NextResponse.json({ ok: true, channels: visible, canCreateChannels: sessionHasPermission(session, Permission.CAN_MANAGE_DISCUSSIONS) });
  } catch (error) {
    console.error('GET /api/channels error:', error);
    return NextResponse.json({ ok: false, error: 'CHANNELS_LOAD_FAILED' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_DISCUSSIONS);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    if (session.userType !== 'owner' && session.userType !== 'system' && session.userType !== 'agent') {
      return NextResponse.json({ ok: false, error: 'CHANNEL_CREATE_FORBIDDEN' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({})) as { name?: unknown; participantIds?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    if (!name) return NextResponse.json({ ok: false, error: 'CHANNEL_NAME_REQUIRED' }, { status: 400 });

    const rawIds = body.participantIds;
    if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 20) {
      return NextResponse.json({ ok: false, error: 'CHANNEL_REQUIRES_1_TO_20_PARTICIPANTS' }, { status: 400 });
    }
    const participantIds = await canonicalParticipants(rawIds);
    if (!participantIds || participantIds.length === 0) {
      return NextResponse.json({ ok: false, error: 'INVALID_CHANNEL_PARTICIPANTS' }, { status: 422 });
    }

    if (session.userType === 'agent') {
      const actorId = await requireCanonicalAgentId(session.userId);
      if (!participantIds.includes(actorId)) participantIds.push(actorId);
    }
    if (participantIds.length > 20) {
      return NextResponse.json({ ok: false, error: 'CHANNEL_REQUIRES_1_TO_20_PARTICIPANTS' }, { status: 400 });
    }

    const existingAgents = await db.select({ id: agents.id }).from(agents);
    const validIds = new Set(existingAgents.map((agent) => agent.id));
    if (participantIds.some((id) => !validIds.has(id))) {
      return NextResponse.json({ ok: false, error: 'CHANNEL_PARTICIPANT_NOT_FOUND' }, { status: 422 });
    }

    const now = new Date().toISOString();
    const channel = {
      id: generateId('channel'),
      type: 'private',
      name,
      participantIds: JSON.stringify(participantIds),
      createdAt: now,
    };

    await db.transaction(async (tx) => {
      await tx.insert(channelsV2).values(channel);
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: session.userType === 'agent' ? await requireCanonicalAgentId(session.userId) : null,
        eventType: 'channel_created',
        zone: 'chat',
        summary: `إنشاء قناة خاصة: ${name}`,
        payloadJson: JSON.stringify({ channelId: channel.id, participantIds }),
        createdAt: now,
      });
    });

    return NextResponse.json({ ok: true, channel }, { status: 201 });
  } catch (error) {
    console.error('POST /api/channels error:', error);
    return NextResponse.json({ ok: false, error: 'CHANNEL_CREATE_FAILED' }, { status: 500 });
  }
}
