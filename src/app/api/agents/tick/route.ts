import { NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { executeAutonomousTick } from '@/lib/runtime/autonomousWorker';

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;

  try {
    const startedAt = Date.now();
    const tickedAt = new Date().toISOString();
    const jobs = await executeAutonomousTick();

    return NextResponse.json({
      ok: true,
      queued: true,
      tickedAt,
      durationMs: Date.now() - startedAt,
      jobsQueued: jobs.length,
      jobIds: jobs.map((job) => job.id),
      message: jobs.length
        ? 'Autonomous tick jobs queued for the durable worker'
        : 'No eligible staff agents found; no jobs were queued',
    }, { status: 202 });
  } catch (error) {
    console.error('POST /api/agents/tick error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to queue autonomous agent tick', details: String(error) },
      { status: 500 }
    );
  }
}
