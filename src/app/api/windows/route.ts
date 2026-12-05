import { NextRequest, NextResponse } from 'next/server';
import { db, upsertWindow } from '@/db';
import { windowsV2 } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';
import { requireCanonicalAgentId } from '@/lib/auth/identity';

function nowIso(): string {
  return new Date().toISOString();
}

async function resolveWindowUserId(session: NonNullable<ReturnType<typeof requirePermission>['session']>): Promise<string> {
  if (session.userType === 'agent') return requireCanonicalAgentId(session.userId);
  if (session.userType === 'system') return 'system';
  return 'owner';
}

function toJsonText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'windows.read', 'windows/*'))) {
    return NextResponse.json({ ok: false, error: 'WINDOW_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const userId = await resolveWindowUserId(auth.session!);
    const windows = await db
      .select()
      .from(windowsV2)
      .where(eq(windowsV2.userId, userId));
    return NextResponse.json({ ok: true, windows });
  } catch (error) {
    console.error('GET /api/windows error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to fetch windows', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'windows.manage', 'windows/*'))) {
    return NextResponse.json({ ok: false, error: 'WINDOW_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const userId = await resolveWindowUserId(auth.session!);
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    if (typeof body.id !== 'string' || !body.id.trim() || typeof body.type !== 'string' || !body.type.trim()) {
      return NextResponse.json({ ok: false, error: 'Window id and type are required' }, { status: 400 });
    }

    const now = nowIso();
    const windowData = {
      id: body.id.trim(),
      userId,
      type: body.type.trim(),
      title: typeof body.title === 'string' ? body.title : null,
      bounds: toJsonText(body.bounds),
      state: typeof body.state === 'string' ? body.state : 'open',
      metadata: toJsonText(body.metadata),
      createdAt: now,
      updatedAt: now,
    };

    const window = await upsertWindow(windowData);
    if (!window) {
      return NextResponse.json({ ok: false, error: 'Window belongs to another user' }, { status: 409 });
    }

    return NextResponse.json({ ok: true, window }, { status: 201 });
  } catch (error) {
    console.error('POST /api/windows error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to create window', details: String(error) },
      { status: 500 }
    );
  }
}