import { NextResponse } from 'next/server';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasRuntimeWorkerToken } from '@/lib/auth/runtime';
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';
import { runRuntimeQueueOnce } from '@/lib/runtime/autonomousWorker';
import { hasSessionCapability } from '@/lib/governance/capabilities';

export async function POST(req: Request) {
  const tokenAuthorized = hasRuntimeWorkerToken(req);
  const auth = tokenAuthorized ? null : await requireFreshPermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!tokenAuthorized && !auth?.authorized) return auth?.response ?? NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 });
  if (!tokenAuthorized && auth?.session && !(await hasSessionCapability(auth.session, 'runtime.trigger', 'runtime/schedule-tick'))) {
    return NextResponse.json({ ok: false, error: 'RUNTIME_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const startedAt = Date.now();
    const dedupeKey = `manual-schedule-tick:${Math.floor(Date.now() / 60_000)}`;
    const eventId = await emitAutonomousEvent('schedule_tick', { requestedBy: auth?.session?.userId ?? (tokenAuthorized ? 'external-runtime' : 'unknown') }, 'manual-tick', dedupeKey);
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
