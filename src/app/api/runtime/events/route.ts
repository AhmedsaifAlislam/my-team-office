import { NextRequest, NextResponse } from 'next/server';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/db';
import { runtimeEventsV2 } from '@/db/schema';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;
  const session = auth.session!;
  if (session.userType !== 'owner' && session.userType !== 'system') {
    return NextResponse.json({ ok: false, error: 'RUNTIME_QUEUE_ACCESS_FORBIDDEN' }, { status: 403 });
  }

  try {
    const [counts, events] = await Promise.all([
      db.select({ status: runtimeEventsV2.status, count: sql<number>`COUNT(*)` })
        .from(runtimeEventsV2)
        .groupBy(runtimeEventsV2.status),
      db.select().from(runtimeEventsV2)
        .orderBy(desc(runtimeEventsV2.createdAt))
        .limit(100),
    ]);
    const summary = { pending: 0, processing: 0, completed: 0, dead: 0 };
    for (const row of counts) {
      if (row.status in summary) summary[row.status as keyof typeof summary] = Number(row.count);
    }
    return NextResponse.json({ ok: true, summary, events });
  } catch (error) {
    console.error('GET /api/runtime/events error:', error);
    return NextResponse.json({ ok: false, error: 'RUNTIME_QUEUE_UNAVAILABLE' }, { status: 500 });
  }
}
