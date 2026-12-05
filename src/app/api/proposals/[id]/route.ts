import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { proposals, activityEvents } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { createTask } from '@/db';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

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

    const updatedAt = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      decisionStatus,
      saifNote,
      updatedAt,
    };

    const [proposal] = await db.update(proposals).set(updateData).where(eq(proposals.id, id)).returning();

    // Log activity to unified activity_events_v2
    const now = new Date().toISOString();
    await db.insert(activityEvents).values({
      id: `evt-${Date.now()}-proposal-${id}`,
      agentId: 'owner',
      eventType: 'proposal_decision',
      zone: 'boardroom',
      kind: 'proposal',
      summary: `مقترح: ${proposal.title} - ${action === 'convert_to_task' ? 'تحويل لمهمة' : decisionStatus}`,
      payloadJson: JSON.stringify({ proposalId: id, decisionStatus, saifNote, taskId: createdTask?.id ?? null }),
      riskLevel: 'low',
      correlationId: id,
      createdAt: now,
    });
    await emitAutonomousEvent('proposal_decided', { proposalId: id, decisionStatus, action, taskId: createdTask?.id ?? null }, `proposal:${id}:${decisionStatus}:${updatedAt}`).catch((eventError) => console.error('[proposals] event enqueue failed', eventError));

    return NextResponse.json({ ok: true, proposal, task: createdTask });
  } catch (error) {
    console.error('Update proposal error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update proposal', details: String(error) }, { status: 500 });
  }
}