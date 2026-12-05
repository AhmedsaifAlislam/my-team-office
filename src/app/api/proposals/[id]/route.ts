import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { proposals, activityEvents, runtimeEventsV2, tasksV2 } from '@/db/schema';
import { requireFreshPermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { hasSessionCapability } from '@/lib/governance/capabilities';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'proposals.approve', 'proposals/*'))) {
    return NextResponse.json({ ok: false, error: 'APPROVAL_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, error: 'INVALID_REQUEST_BODY' }, { status: 400 });

    const decisionStatus = body.decisionStatus ?? body.status;
    const action = body.action;
    if (!['approved', 'rejected', 'needs_revision'].includes(String(decisionStatus))) {
      return NextResponse.json({ ok: false, error: 'INVALID_PROPOSAL_DECISION' }, { status: 400 });
    }
    if (action !== undefined && action !== 'convert_to_task') {
      return NextResponse.json({ ok: false, error: 'INVALID_PROPOSAL_ACTION' }, { status: 400 });
    }
    if (action === 'convert_to_task' && decisionStatus !== 'approved') {
      return NextResponse.json({ ok: false, error: 'TASK_CONVERSION_REQUIRES_APPROVAL' }, { status: 409 });
    }

    const noteValue = body.saifNote ?? body.note ?? null;
    if (noteValue !== null && (typeof noteValue !== 'string' || noteValue.length > 1000)) {
      return NextResponse.json({ ok: false, error: 'INVALID_PROPOSAL_NOTE' }, { status: 400 });
    }

    const [current] = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
    if (!current) return NextResponse.json({ ok: false, error: 'PROPOSAL_NOT_FOUND' }, { status: 404 });
    if (current.decisionStatus !== 'pending_saif') {
      return NextResponse.json({ ok: false, error: 'PROPOSAL_ALREADY_DECIDED' }, { status: 409 });
    }

    const session = auth.session!;
    const actorAgentId = session.userType === 'agent'
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const now = new Date().toISOString();
    const taskId = action === 'convert_to_task' ? generateId('task') : null;
    const createdTask = taskId ? {
      id: taskId,
      title: current.title,
      description: current.summary,
      project: current.targetPath ?? null,
      assigneeId: null,
      status: 'INBOX',
      priority: 'high',
      dueAt: null,
      createdBy: session.userId,
      evidence: current.critiqueNotes,
      nextAction: 'مراجعة المهمة الناتجة عن اعتماد المقترح',
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    } : null;
    const saifNote = taskId
      ? `تم تحويل المقترح إلى مهمة (${taskId})`
      : typeof noteValue === 'string' ? noteValue : null;

    const updated = await db.transaction(async (tx) => {
      const [proposal] = await tx.update(proposals).set({
        decisionStatus: String(decisionStatus),
        saifNote,
        updatedAt: now,
      }).where(and(
        eq(proposals.id, id),
        eq(proposals.decisionStatus, 'pending_saif'),
      )).returning();
      if (!proposal) return null;

      if (createdTask) {
        await tx.insert(tasksV2).values(createdTask);
        await tx.insert(activityEvents).values({
          id: generateId('evt'),
          agentId: actorAgentId,
          eventType: 'task_created',
          zone: 'tasks',
          summary: `تم إنشاء المهمة: ${createdTask.title}`,
          payloadJson: JSON.stringify({ taskId, sourceProposalId: id, status: 'INBOX', priority: 'high' }),
          createdAt: now,
        });
        await tx.insert(runtimeEventsV2).values({
          id: `runtime-proposal-task-${id}`,
          eventType: 'task_created',
          payloadJson: JSON.stringify({ taskId, title: createdTask.title, assigneeId: null, status: 'INBOX', priority: 'high' }),
          correlationId: id,
          dedupeKey: `proposal-task-created:${id}`,
          status: 'pending',
          attempts: 0,
          availableAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
          createdAt: now,
          updatedAt: now,
          processedAt: null,
        }).onConflictDoNothing();
      }

      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: actorAgentId,
        eventType: 'proposal_decision',
        zone: 'boardroom',
        kind: 'proposal',
        summary: `مقترح: ${proposal.title} - ${taskId ? 'تحويل لمهمة' : decisionStatus}`,
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, note: saifNote, taskId }),
        riskLevel: 'low',
        correlationId: id,
        createdAt: now,
      });
      await tx.insert(runtimeEventsV2).values({
        id: `runtime-proposal-${id}-decision`,
        eventType: 'proposal_decided',
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, title: proposal.title, taskId }),
        correlationId: id,
        dedupeKey: `proposal-decision:${id}`,
        status: 'pending',
        attempts: 0,
        availableAt: now,
        leaseOwner: null,
        leaseExpiresAt: null,
        lastError: null,
        createdAt: now,
        updatedAt: now,
        processedAt: null,
      }).onConflictDoNothing();
      return proposal;
    });

    if (!updated) return NextResponse.json({ ok: false, error: 'PROPOSAL_ALREADY_DECIDED' }, { status: 409 });
    return NextResponse.json({ ok: true, proposal: updated, task: createdTask });
  } catch (error) {
    console.error('Update proposal error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update proposal' }, { status: 500 });
  }
}
