import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { windowsV2 } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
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

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    if (!(await hasSessionCapability(auth.session!, 'windows.read', `windows/${id}`))) {
      return NextResponse.json({ ok: false, error: 'WINDOW_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const userId = await resolveWindowUserId(auth.session!);
    const window = await db
      .select()
      .from(windowsV2)
      .where(and(eq(windowsV2.id, id), eq(windowsV2.userId, userId)))
      .limit(1);
    if (!window[0]) {
      return NextResponse.json({ ok: false, error: 'Window not found' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, window: window[0] });
  } catch (error) {
    console.error('GET /api/windows/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to fetch window', details: String(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    if (!(await hasSessionCapability(auth.session!, 'windows.manage', `windows/${id}`))) {
      return NextResponse.json({ ok: false, error: 'WINDOW_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const userId = await resolveWindowUserId(auth.session!);
    const body = await req.json().catch(() => ({})) as any;

    const patch: Record<string, unknown> = { updatedAt: nowIso() };
    if (body.type !== undefined) {
      if (typeof body.type !== 'string' || !body.type.trim()) {
        return NextResponse.json({ ok: false, error: 'Invalid window type' }, { status: 400 });
      }
      patch.type = body.type.trim();
    }
    if (body.title !== undefined) {
      if (body.title !== null && typeof body.title !== 'string') {
        return NextResponse.json({ ok: false, error: 'Invalid window title' }, { status: 400 });
      }
      patch.title = body.title;
    }
    if (body.bounds !== undefined) patch.bounds = toJsonText(body.bounds);
    if (body.state !== undefined) {
      if (typeof body.state !== 'string' || !['open', 'minimized', 'closed'].includes(body.state)) {
        return NextResponse.json({ ok: false, error: 'Invalid window state' }, { status: 400 });
      }
      patch.state = body.state;
    }
    if (body.metadata !== undefined) patch.metadata = toJsonText(body.metadata);

    const result = await db
      .update(windowsV2)
      .set(patch)
      .where(and(eq(windowsV2.id, id), eq(windowsV2.userId, userId)))
      .returning({ id: windowsV2.id });

    if (result.length === 0) {
      return NextResponse.json({ ok: false, error: 'Window not found' }, { status: 404 });
    }

    const updated = await db
      .select()
      .from(windowsV2)
      .where(and(eq(windowsV2.id, id), eq(windowsV2.userId, userId)))
      .limit(1);

    return NextResponse.json({ ok: true, window: updated[0] });
  } catch (error) {
    console.error('PATCH /api/windows/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to update window', details: String(error) },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    if (!(await hasSessionCapability(auth.session!, 'windows.manage', `windows/${id}`))) {
      return NextResponse.json({ ok: false, error: 'WINDOW_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const userId = await resolveWindowUserId(auth.session!);
    const result = await db
      .delete(windowsV2)
      .where(and(eq(windowsV2.id, id), eq(windowsV2.userId, userId)))
      .returning({ id: windowsV2.id });

    if (result.length === 0) {
      return NextResponse.json({ ok: false, error: 'Window not found' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, deleted: true });
  } catch (error) {
    console.error('DELETE /api/windows/[id] error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to delete window', details: String(error) },
      { status: 500 }
    );
  }
}