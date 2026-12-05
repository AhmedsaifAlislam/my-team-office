import { NextResponse } from 'next/server';
import { listActivityEvents } from '@/db';
import { requirePermission, Permission } from '@/lib/auth/permissions';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const url = new URL(req.url);
    const agentId = url.searchParams.get('agentId');
    const limit = Number(url.searchParams.get('limit') || '100');
    const rows = await listActivityEvents(agentId, limit);

    return NextResponse.json({ events: rows });
  } catch (error) {
    return NextResponse.json(
      { error: 'فشل جلب سجل الأحداث', details: String(error) },
      { status: 500 }
    );
  }
}