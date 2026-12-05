import { NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { executeAutonomousTick } from '@/lib/runtime/autonomousWorker';

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;

  try {
    const startedAt = Date.now();
    const nowIso = new Date().toISOString();

    // Execute the autonomous tick using the shared worker function
    await executeAutonomousTick();

    return NextResponse.json({
      ok: true,
      tickedAt: nowIso,
      durationMs: Date.now() - startedAt,
      message: 'Autonomous tick executed successfully',
    });
  } catch (error) {
    console.error('POST /api/agents/tick error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to execute autonomous agent tick', details: String(error) },
      { status: 500 }
    );
  }
}