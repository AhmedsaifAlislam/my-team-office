import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { windowsV2 } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';

function nowIso(): string {
  return new Date().toISOString();
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const userId = auth.session?.agentId ?? 'owner';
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
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const userId = auth.session?.agentId ?? 'owner';
    const body = await req.json().catch(() => ({})) as any;

    const patch: Record<string, unknown> = { updatedAt: nowIso() };
    const allowedFields = ['type', 'title', 'bounds', 'state', 'metadata'];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        patch[field] = body[field];
      }
    }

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
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const userId = auth.session?.agentId ?? 'owner';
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