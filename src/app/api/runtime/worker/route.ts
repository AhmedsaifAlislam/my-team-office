import { NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { runRuntimeQueueOnce } from '@/lib/runtime/autonomousWorker';

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;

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
