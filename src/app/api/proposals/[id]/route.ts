import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { proposals, activityEvents, runtimeEventsV2 } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { createTask } from '@/db';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { generateId } from '@/lib/utils';
import { hasSessionCapability } from '@/lib/governance/capabilities';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'proposals.approve', 'proposals/*'))) {
    return NextResponse.json({ ok: false, error: 'APPROVAL_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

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

    // "Convert to task" must have a real, visible effect: create an actual task row.
    let createdTask: Awaited<ReturnType<typeof createTask>> | null = null;
    if (action === 'convert_to_task') {
      createdTask = await createTask({
        title: current.title,
        description: current.summary,
        project: current.targetPath ?? null,
        status: 'INBOX',
        priority: 'high',
        createdBy: 'owner',
        evidence: current.critiqueNotes,
        nextAction: 'مراجعة المهمة الناتجة عن اعتماد المقترح',
      });
      saifNote = `تم تحويل المقترح إلى مهمة (${createdTask.id})`;
    }

    const updateData: Record<string, unknown> = {
      decisionStatus,
      saifNote,
      updatedAt: new Date().toISOString(),
    };

    const now = new Date().toISOString();
    const [proposal] = await db.transaction(async (tx) => {
      const rows = await tx.update(proposals).set(updateData).where(eq(proposals.id, id)).returning();
      if (!rows[0]) return [];
      await tx.insert(activityEvents).values({
        id: generateId('evt'),
        agentId: 'owner',
        eventType: 'proposal_decision',
        zone: 'boardroom',
        kind: 'proposal',
        summary: `مقترح: ${rows[0].title} - ${action === 'convert_to_task' ? 'تحويل لمهمة' : decisionStatus}`,
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, saifNote, taskId: createdTask?.id ?? null }),
        riskLevel: 'low',
        correlationId: id,
        createdAt: now,
      });
      await tx.insert(runtimeEventsV2).values({
        id: `runtime-proposal-${id}-${now}`,
        eventType: 'proposal_decided',
        payloadJson: JSON.stringify({ proposalId: id, decisionStatus, title: rows[0].title, taskId: createdTask?.id ?? null }),
        correlationId: id,
        dedupeKey: `proposal-decision:${id}:${now}`,
        status: 'pending', attempts: 0, availableAt: now,
        leaseOwner: null, leaseExpiresAt: null, lastError: null,
        createdAt: now, updatedAt: now, processedAt: null,
      }).onConflictDoNothing();
      return rows;
    });
    if (!proposal) return NextResponse.json({ ok: false, error: 'Proposal not found' }, { status: 404 });
    return NextResponse.json({ ok: true, proposal, task: createdTask });
  } catch (error) {
    console.error('Update proposal error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update proposal', details: String(error) }, { status: 500 });
  }
}