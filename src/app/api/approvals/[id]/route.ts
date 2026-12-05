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

  const decision = body.decision === "approved" ? "approved" : "rejected";
  const decidedBy = auth.session?.agentId ?? 'owner';
  const approval = await decideApproval(id, decision, decidedBy, body.note ?? undefined);
  if (!approval) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }

  await emitAutonomousEvent('approval_decided', { approvalId: id, decision, decidedBy }, `approval:${id}:${decision}`).catch((error) => console.error('[approvals] event enqueue failed', error));
  return NextResponse.json({ ok: true, approval });
}