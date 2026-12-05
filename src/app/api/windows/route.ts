import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { windowsV2 } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';

function nowIso(): string {
  return new Date().toISOString();
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const userId = auth.session?.agentId ?? 'owner';
    const windows = await db
      .select()
      .from(windowsV2)
      .where(eq(windowsV2.userId, userId))
      .execute();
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
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const userId = auth.session?.agentId ?? 'owner';
    const body = await req.json().catch(() => ({})) as any;

    const now = nowIso();
    const windowData = {
      id: body.id,
      userId,
      type: body.type,
      title: body.title ?? null,
      bounds: body.bounds ?? null,
      state: body.state ?? 'open',
      metadata: body.metadata ?? null,
      createdAt: now,
      updatedAt: now,
    };

    await db
      .insert(windowsV2)
      .values(windowData)
      .onConflictDoUpdate({
        target: [windowsV2.id, windowsV2.userId],
        set: { ...windowData, updatedAt: now },
      });

    return NextResponse.json({ ok: true, window: windowData }, { status: 201 });
  } catch (error) {
    console.error('POST /api/windows error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to create window', details: String(error) },
      { status: 500 }
    );
  }
}