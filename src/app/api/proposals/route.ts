import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { proposals } from '@/db/schema';
import crypto from 'node:crypto';
import { requirePermission, Permission, sessionHasPermission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const manager = session.userType === 'owner' || session.userType === 'system' || sessionHasPermission(session, Permission.CAN_MANAGE_PROPOSALS);
    const rows = await db.select().from(proposals).orderBy(desc(proposals.createdAt));
    if (manager) return NextResponse.json({ ok: true, proposals: rows });
    if (session.userType !== 'agent') return NextResponse.json({ ok: true, proposals: [] });
    const agentId = await requireCanonicalAgentId(session.userId);
    const visible = rows.filter((proposal) => {
      try {
        const ids = JSON.parse(proposal.proposedByAgentIds || '[]');
        return Array.isArray(ids) && ids.includes(agentId);
      } catch { return false; }
    });
    return NextResponse.json({ ok: true, proposals: visible });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل جلب المقترحات', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_MANAGE_PROPOSALS);
  if (!auth.authorized) return auth.response!;

  try {
    const body = (await req.json()) as {
      discussionId?: string;
      title?: string;
      summary?: string;
      description?: string;
      critiqueNotes?: string;
      proposedByAgentIds?: string[];
      targetPath?: string;
    };

    const title = String(body.title || '').trim();
    const summary = String(body.summary || body.description || '').trim();

    if (!title || !summary) {
      return NextResponse.json(
        { ok: false, error: 'عنوان المقترح وملخصه/وصفه مطلوبان' },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const record = {
      id: `prop-${crypto.randomUUID().slice(0, 10)}`,
      discussionId: body.discussionId && body.discussionId.trim() !== '' ? body.discussionId.trim() : null,
      title,
      summary,
      critiqueNotes: body.critiqueNotes?.trim() || 'تمت المراجعة النقدية قبل العرض.',
      proposedByAgentIds: JSON.stringify(body.proposedByAgentIds || []),
      targetPath: body.targetPath || null,
      decisionStatus: 'pending_saif',
      saifNote: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(proposals).values(record);
    await emitAutonomousEvent('proposal_created', { proposalId: record.id, title: record.title }, `proposal-created:${record.id}`).catch((eventError) => console.error('[proposals] event enqueue failed', eventError));
    return NextResponse.json({ ok: true, proposal: record }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل إنشاء المقترح', details: String(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;

  try {
    const body = (await req.json()) as {
      id?: string;
      decisionStatus?: 'pending_saif' | 'approved' | 'rejected' | 'needs_revision';
      saifNote?: string;
    };

    if (!body.id || !body.decisionStatus) {
      return NextResponse.json({ ok: false, error: 'معرف المقترح وحالة القرار مطلوبان' }, { status: 400 });
    }

    await db
      .update(proposals)
      .set({
        decisionStatus: body.decisionStatus,
        saifNote: body.saifNote ?? null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(proposals.id, body.id));

    await emitAutonomousEvent('proposal_decided', { proposalId: body.id, decisionStatus: body.decisionStatus }, `proposal:${body.id}:${body.decisionStatus}`).catch((eventError) => console.error('[proposals] event enqueue failed', eventError));
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل تحديث قرار المقترح', details: String(error) },
      { status: 500 }
    );
  }
}