import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { proposals, runtimeEventsV2 } from '@/db/schema';
import crypto from 'node:crypto';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { hasSessionCapability } from '@/lib/governance/capabilities';

export async function GET(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const rows = await db.select().from(proposals).orderBy(desc(proposals.createdAt));
    return NextResponse.json({ ok: true, proposals: rows });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل جلب المقترحات', details: String(error) },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_MANAGE_PROPOSALS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'proposals.create', 'proposals/*'))) {
    return NextResponse.json({ ok: false, error: 'PROPOSAL_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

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

    await db.transaction(async (tx) => {
      await tx.insert(proposals).values(record);
      await tx.insert(runtimeEventsV2).values({
        id: `runtime-proposal-${record.id}-created`,
        eventType: 'proposal_created',
        payloadJson: JSON.stringify({ proposalId: record.id, title: record.title, proposedByAgentIds: body.proposedByAgentIds ?? [] }),
        correlationId: record.id,
        dedupeKey: `proposal-created:${record.id}`,
        status: 'pending', attempts: 0, availableAt: now,
        leaseOwner: null, leaseExpiresAt: null, lastError: null,
        createdAt: now, updatedAt: now, processedAt: null,
      }).onConflictDoNothing();
    });
    return NextResponse.json({ ok: true, proposal: record }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل إنشاء المقترح', details: String(error) },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'proposals.approve', 'proposals/*'))) {
    return NextResponse.json({ ok: false, error: 'APPROVAL_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      decisionStatus?: 'pending_saif' | 'approved' | 'rejected' | 'needs_revision';
      saifNote?: string;
    };

    if (!body.id || !body.decisionStatus) {
      return NextResponse.json({ ok: false, error: 'معرف المقترح وحالة القرار مطلوبان' }, { status: 400 });
    }
    if (!['pending_saif', 'approved', 'rejected', 'needs_revision'].includes(body.decisionStatus)) {
      return NextResponse.json({ ok: false, error: 'INVALID_PROPOSAL_DECISION' }, { status: 400 });
    }
    if (body.saifNote !== undefined && (typeof body.saifNote !== 'string' || body.saifNote.length > 1000)) {
      return NextResponse.json({ ok: false, error: 'INVALID_PROPOSAL_NOTE' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const [updated] = await db.transaction(async (tx) => {
      const rows = await tx.update(proposals).set({
        decisionStatus: body.decisionStatus,
        saifNote: body.saifNote ?? null,
        updatedAt: now,
      }).where(and(eq(proposals.id, body.id!), eq(proposals.decisionStatus, 'pending_saif'))).returning();
      if (!rows[0]) return [];
      await tx.insert(runtimeEventsV2).values({
        id: `runtime-proposal-${rows[0].id}-${now}`,
        eventType: 'proposal_decided',
        payloadJson: JSON.stringify({ proposalId: rows[0].id, decisionStatus: rows[0].decisionStatus, title: rows[0].title }),
        correlationId: rows[0].id,
        dedupeKey: `proposal-decision:${rows[0].id}:${now}`,
        status: 'pending', attempts: 0, availableAt: now,
        leaseOwner: null, leaseExpiresAt: null, lastError: null,
        createdAt: now, updatedAt: now, processedAt: null,
      }).onConflictDoNothing();
      return rows;
    });
    if (!updated) return NextResponse.json({ ok: false, error: 'PROPOSAL_NOT_FOUND_OR_ALREADY_DECIDED' }, { status: 409 });
    return NextResponse.json({ ok: true, proposal: updated });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: 'فشل تحديث قرار المقترح', details: String(error) },
      { status: 500 }
    );
  }
}