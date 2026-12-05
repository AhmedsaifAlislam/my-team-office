import { NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { runAgentWorkerOnce } from '@/lib/runtime/autonomousWorker';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Request-driven fallback for serverless/container hosts that do not keep
 * instrumentation timers alive between requests. A database lease prevents
 * overlap with the process-local worker.
 */
export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;

  try {
    await runAgentWorkerOnce();
    return NextResponse.json({
      ok: true,
      invoked: true,
      message: 'Durable worker pump was invoked; a job is processed only if this instance acquired the database lease.',
      invokedAt: new Date().toISOString(),
    }, { status: 202 });
  } catch (error) {
    console.error('[runtime/worker] pump failed', error);
    return NextResponse.json({ ok: false, error: 'RUNTIME_WORKER_PUMP_FAILED' }, { status: 500 });
  }
}
