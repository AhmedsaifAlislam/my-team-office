import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import { agentJobsV2 } from '@/db/schema';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { getAgentJobQueueStats } from '@/lib/runtime/queue';

const JOB_STATUSES = ['queued', 'running', 'retry', 'completed', 'dead', 'cancelled'] as const;

function safeJson(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const manager = session.userType === 'owner' || session.userType === 'system' ||
      sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
    const filters: SQL[] = [];
    if (!manager) {
      if (session.userType !== 'agent') {
        return NextResponse.json({ ok: false, error: 'RUNTIME_JOB_ACCESS_FORBIDDEN' }, { status: 403 });
      }
      filters.push(eq(agentJobsV2.agentId, await requireCanonicalAgentId(session.userId)));
    }

    const status = req.nextUrl.searchParams.get('status');
    if (status) {
      if (!JOB_STATUSES.includes(status as (typeof JOB_STATUSES)[number])) {
        return NextResponse.json({ ok: false, error: 'INVALID_JOB_STATUS' }, { status: 400 });
      }
      filters.push(eq(agentJobsV2.status, status));
    }
    const requested = Number(req.nextUrl.searchParams.get('limit') || 100);
    const limit = Number.isFinite(requested) ? Math.min(300, Math.max(1, Math.floor(requested))) : 100;
    const jobs = await db.select().from(agentJobsV2)
      .where(filters.length ? and(...filters) : undefined)
      .orderBy(desc(agentJobsV2.createdAt))
      .limit(limit);

    return NextResponse.json({
      ok: true,
      jobs: jobs.map((job) => ({
        ...job,
        payload: safeJson(job.payloadJson),
        result: job.resultJson ? safeJson(job.resultJson) : null,
      })),
      canTriggerWorker: sessionHasPermission(session, Permission.CAN_TRIGGER_AUTONOMOUS),
      ...(manager ? { queueStats: await getAgentJobQueueStats() } : {}),
    });
  } catch (error) {
    console.error('GET /api/runtime/jobs error:', error);
    return NextResponse.json({ ok: false, error: 'RUNTIME_JOB_LIST_FAILED' }, { status: 500 });
  }
}
