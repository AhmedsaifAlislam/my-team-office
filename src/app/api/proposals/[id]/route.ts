import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { proposals } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { addAgentActivity, createTask } from '@/lib/db';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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
    let createdTask: ReturnType<typeof createTask> | null = null;
    if (action === 'convert_to_task') {
      createdTask = createTask({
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

    const [proposal] = await db.update(proposals).set(updateData).where(eq(proposals.id, id)).returning();

    // Log activity
    await addAgentActivity({
      agentId: 'owner',
      type: 'proposal_decision',
      title: `مقترح: ${proposal.title}`,
      description:
        action === 'convert_to_task'
          ? `تم تحويل المقترح إلى مهمة (${createdTask?.id})`
          : `تم ${
              decisionStatus === 'approved'
                ? 'الموافقة'
                : decisionStatus === 'rejected'
                  ? 'الرفض'
                  : decisionStatus === 'needs_revision'
                    ? 'طلب المراجعة'
                    : 'تحديث'
            } على المقترح`,
      meta: { proposalId: id, decisionStatus, saifNote, taskId: createdTask?.id ?? null },
    });

    return NextResponse.json({ ok: true, proposal, task: createdTask });
  } catch (error) {
    console.error('Update proposal error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to update proposal', details: String(error) }, { status: 500 });
  }
}
