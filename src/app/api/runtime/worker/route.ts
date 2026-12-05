import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextResponse } from 'next/server';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasRuntimeWorkerToken } from '@/lib/auth/runtime';
import { runRuntimeQueueOnce } from '@/lib/runtime/autonomousWorker';
import { hasSessionCapability } from '@/lib/governance/capabilities';

async function pOSTHandler(req: Request) {
  const tokenAuthorized = hasRuntimeWorkerToken(req);
  const auth = tokenAuthorized ? null : await requireFreshPermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!tokenAuthorized && !auth?.authorized) return auth?.response ?? NextResponse.json({ ok: false, error: 'UNAUTHORIZED' }, { status: 401 });
  if (!tokenAuthorized && auth?.session && !(await hasSessionCapability(auth.session, 'runtime.trigger', 'runtime/worker'))) {
    return NextResponse.json({ ok: false, error: 'RUNTIME_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const startedAt = Date.now();
    const claimed = await runRuntimeQueueOnce();
    return NextResponse.json({
      ok: true,
      claimed,
      durationMs: Date.now() - startedAt,
      message: 'Runtime queue batch processed',
    });
  } catch (error) {
    console.error('POST /api/runtime/worker error:', error);
    return NextResponse.json({ ok: false, error: 'RUNTIME_WORKER_FAILED' }, { status: 500 });
  }
}


export const POST = withApiMetrics(pOSTHandler);
