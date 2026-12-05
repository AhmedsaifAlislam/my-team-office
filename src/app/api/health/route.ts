import { NextResponse } from 'next/server';
import { db } from '@/db';
import { agents } from '@/db/schema';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await db.select({ id: agents.id }).from(agents).limit(1);
    return NextResponse.json(
      { ok: true, database: 'ok', timestamp: new Date().toISOString() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, database: 'unavailable', timestamp: new Date().toISOString() },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
