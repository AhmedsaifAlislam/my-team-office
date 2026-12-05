import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { proposals, activityEvents, runtimeEventsV2, tasksV2 } from '@/db/schema';
import { and, eq } from 'drizzle-orm';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { generateId } from '@/lib/utils';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = requirePermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await params;
    const body = await req.json();

    // Support both field names for compatibility
    const decisionStatus = body.decisionStatus || body.status;
    const action = body.action as string | undefined;
    let saifNote = body.saifNote ?? body.note ?? null;

    const validStatuses = [
      'pending_saif',
      'approved',
      'rejected',
      'needs_revision',
      'converted_to_task',
      'implemented',
    ];
    if (!validStatuses.includes(decisionStatus)) {
      return NextResponse.json({ ok: false, error: 'Invalid status' }, { status: 400 });
    }

    const existing = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
    const current = existing[0];
    if (!current) {
      return NextResponse.json({ ok: false, error: 'Proposal not found' }, { status: 404 });
    }

    if (action === 'convert_to_task') saifNote = `تم تحويل المقترح إلى مهمة (task_proposal_${id})`;
    const now = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      decisionStatus,
      saifNote,
      updatedAt: now,
    };

    const outcome = await db.transaction(async (tx) => {
      const [proposal] = await tx.update(proposals)
        .set(updateData)
        .where(and(eq(proposals.id, id), eq(proposals.updatedAt, current.updatedAt)))
        .returning();
      if (!proposal) return null;

      let createdTask: typeof tasksV2.$inferSelect | null = null;
      if (action === 'convert_to_task') {
        const taskId = `task_proposal_${id}`;
        const [existingTask] = await tx.select().from(tasksV2).where(eq(tasksV2.id, taskId)).limit(1);
        if (existingTask) {
          createdTask = existingTask;
        } else {
          const task = {
            id: taskId,
            title: current.title,
            description: current.summary,
            project: current.targetPath ?? null,
            assigneeId: null,
            status: 'INBOX',
            priority: 'high',
            dueAt: null,
            createdBy: 'owner',
            evidence: current.critiqueNotes,
            nextAction: 'مراجعة المهمة الناتجة عن اعتماد المقترح',
            createdAt: now,
            updatedAt: now,
            completedAt: null,
          };
          const [insertedTask] = await tx.insert(tasksV2).values(task).returning();
          createdTask = insertedTask;
          await tx.insert(activityEvents).values({
            id: `evt-task-created-${taskId}`,
            agentId: null,
            eventType: 'task_created',
            zone: 'tasks',
            summary: `تم إنشاء المهمة من المقترح: ${task.title}`,
            payloadJson: JSON.stringify({ taskId, proposalId: id, status: task.status, priority: task.priority }),
            createdAt: now,
          }).onConflictDoNothing();
          await tx.insert(runtimeEventsV2).values({
            id: `runtime-task-created-${taskId}`,
            eventType: 'task_created',
            payloadJson: JSON.stringify({ taskId, title: task.title, status: task.status, priority: task.priority, proposalId: id }),
            correlationId: taskId,
            dedupeKey: `task-created:${taskId}`,
            status: 'pending', attempts: 0, availableAt: now,
            leaseOwner: null, leaseExpiresAt: null, lastError: null,
            createdAt: now, updatedAt: now, processedAt: null,
          }).onConflictDoNothing();
        }
      }

      await tx.insert(activityEvents).values({
        id: `evt-proposal-decision-${id}-${now}`,
        agentId: null,
        eventType: 'proposal_decision',
        zone: 'boardroom',
        kind: 'proposal',
        summary: `مقترح: ${proposal.title} - ${action === 'convert_to_task' ? 'تحويل لمهمة' : decisionStatus}`,
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, saifNote, taskId: createdTask?.id ?? null }),
        riskLevel: 'low',
        correlationId: id,
        createdAt: now,
      }).onConflictDoNothing();
      await tx.insert(runtimeEventsV2).values({
        id: `runtime-proposal-${id}-${now}`,
        eventType: 'proposal_decided',
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, title: proposal.title, taskId: createdTask?.id ?? null }),
        correlationId: id,
        dedupeKey: `proposal-decision:${id}:${now}`,
        status: 'pending', attempts: 0, availableAt: now,
        leaseOwner: null, leaseExpiresAt: null, lastError: null,
        createdAt: now, updatedAt: now, processedAt: null,
      }).onConflictDoNothing();

      return { proposal, task: createdTask };
    });
    if (!outcome) return NextResponse.json({ ok: false, error: 'PROPOSAL_CONFLICT_RELOAD_AND_RETRY' }, { status: 409 });
    return NextResponse.json({ ok: true, proposal: outcome.proposal, task: outcome.task });
  } catch (error) {
    console.error('Update proposal error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update proposal', details: String(error) }, { status: 500 });
  }
}