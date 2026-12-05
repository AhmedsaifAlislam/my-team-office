import { NextRequest, NextResponse } from "next/server";
import { decideApproval } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = requirePermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;

  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as {
    decision?: string;
    note?: string | null;
  };

  if (body.decision !== "approved" && body.decision !== "rejected") {
    return NextResponse.json({ ok: false, error: "INVALID_APPROVAL_DECISION" }, { status: 400 });
  }
  if (body.note !== undefined && body.note !== null && (typeof body.note !== 'string' || body.note.length > 2000)) {
    return NextResponse.json({ ok: false, error: "INVALID_APPROVAL_NOTE" }, { status: 400 });
  }
  const decision = body.decision;
  const decidedBy = auth.session?.agentId ?? 'owner';
  const approval = await decideApproval(id, decision, decidedBy, body.note ?? undefined);
  if (!approval) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }

  await emitAutonomousEvent('approval_decided', { approvalId: id, decision, decidedBy }, `approval:${id}:${decision}`).catch((error) => console.error('[approvals] event enqueue failed', error));
  return NextResponse.json({ ok: true, approval });
}