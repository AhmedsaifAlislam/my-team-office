import { NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';
import { runRuntimeQueueOnce } from '@/lib/runtime/autonomousWorker';

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;

  try {
    const startedAt = Date.now();
    const dedupeKey = `manual-schedule-tick:${Math.floor(Date.now() / 60_000)}`;
    const eventId = await emitAutonomousEvent('schedule_tick', { requestedBy: auth.session?.userId ?? 'unknown' }, 'manual-tick', dedupeKey);
    const claimed = await runRuntimeQueueOnce();

    return NextResponse.json({
      ok: true,
      eventId,
      queued: true,
      claimed,
      durationMs: Date.now() - startedAt,
      message: 'Manual autonomous tick queued through the durable runtime',
    });
  } catch (error) {
    console.error('POST /api/agents/tick error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to queue autonomous tick' }, { status: 500 });
  }
}
