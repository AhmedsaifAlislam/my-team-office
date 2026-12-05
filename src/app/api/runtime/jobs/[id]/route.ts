import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { activityEvents, agentJobsV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { cancelAgentJob, retryDeadAgentJob } from '@/lib/runtime/queue';

async function authorizeJob(req: NextRequest, id: string, permission: Permission) {
  const auth = requirePermission(req as any, permission);
  if (!auth.authorized) return { response: auth.response! } as const;
  const [job] = await db.select().from(agentJobsV2).where(eq(agentJobsV2.id, id)).limit(1);
  if (!job) return { response: NextResponse.json({ ok: false, error: 'JOB_NOT_FOUND' }, { status: 404 }) } as const;

  const session = auth.session!;
  const manager = session.userType === 'owner' || session.userType === 'system' ||
    sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
  if (!manager) {
    if (session.userType !== 'agent') {
      return { response: NextResponse.json({ ok: false, error: 'JOB_ACCESS_FORBIDDEN' }, { status: 403 }) } as const;
    }
    const agentId = await requireCanonicalAgentId(session.userId);
    if (job.agentId !== agentId) {
      return { response: NextResponse.json({ ok: false, error: 'JOB_ACCESS_FORBIDDEN' }, { status: 403 }) } as const;
    }
  }
  return { auth, job, manager } as const;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authorized = await authorizeJob(req, id, Permission.CAN_READ_STATE);
    if ('response' in authorized) return authorized.response;
    return NextResponse.json({ ok: true, job: authorized.job });
  } catch (error) {
    return NextResponse.json({ ok: false, error: 'JOB_READ_FAILED', details: String(error) }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authorized = await authorizeJob(req, id, Permission.CAN_TRIGGER_AUTONOMOUS);
    if ('response' in authorized) return authorized.response;
    if (authorized.job.kind === 'task_execution') {
      return NextResponse.json({ ok: false, error: 'CANCEL_TASK_VIA_TASK_STATUS' }, { status: 409 });
    }
    const cancelled = await cancelAgentJob(id);
    if (!cancelled) {
      return NextResponse.json({ ok: false, error: 'JOB_NOT_CANCELLABLE' }, { status: 409 });
    }
    const now = new Date().toISOString();
    await db.insert(activityEvents).values({
      id: generateId('evt'),
      agentId: authorized.auth.session?.userType === 'agent'
        ? await requireCanonicalAgentId(authorized.auth.session.userId)
        : null,
      eventType: 'agent_job_cancelled',
      zone: 'boardroom',
      kind: 'runtime',
      summary: 'تم إلغاء مهمة تنفيذ من طابور الوكلاء',
      payloadJson: JSON.stringify({ jobId: id }),
      riskLevel: 'medium',
      correlationId: id,
      createdAt: now,
    });
    return NextResponse.json({ ok: true, cancelled: true });
  } catch (error) {
    console.error('DELETE /api/runtime/jobs/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'JOB_CANCEL_FAILED' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authorized = await authorizeJob(req, id, Permission.CAN_TRIGGER_AUTONOMOUS);
    if ('response' in authorized) return authorized.response;
    if (authorized.job.kind === 'task_execution') {
      return NextResponse.json({ ok: false, error: 'REOPEN_OR_REASSIGN_TASK_TO_RETRY' }, { status: 409 });
    }
    const retried = await retryDeadAgentJob(id);
    if (!retried) return NextResponse.json({ ok: false, error: 'JOB_NOT_RETRYABLE' }, { status: 409 });
    const now = new Date().toISOString();
    await db.insert(activityEvents).values({
      id: generateId('evt'),
      agentId: authorized.auth.session?.userType === 'agent'
        ? await requireCanonicalAgentId(authorized.auth.session.userId)
        : null,
      eventType: 'agent_job_requeued',
      zone: 'boardroom',
      kind: 'runtime',
      summary: 'تمت إعادة مهمة إلى طابور التنفيذ',
      payloadJson: JSON.stringify({ jobId: id }),
      riskLevel: 'medium',
      correlationId: id,
      createdAt: now,
    });
    return NextResponse.json({ ok: true, job: retried }, { status: 202 });
  } catch (error) {
    console.error('POST /api/runtime/jobs/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'JOB_RETRY_FAILED' }, { status: 500 });
  }
}
