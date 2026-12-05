import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents } from '@/db/schema';
import { requirePermission, Permission } from '@/lib/auth/permissions';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const url = new URL(req.url);
    const agentId = url.searchParams.get('agentId');
    const limit = parseInt(url.searchParams.get('limit') || '100');

    const baseQuery = db.select().from(activityEvents).orderBy(desc(activityEvents.createdAt)).limit(limit);

    const rows = agentId
      ? await baseQuery.where(eq(activityEvents.agentId, agentId))
      : await baseQuery;

    return NextResponse.json({ events: rows });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب سجل الأحداث', details: String(error) },
      { status: 500 }
    );
  }
}