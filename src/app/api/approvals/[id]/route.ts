import { NextRequest, NextResponse } from "next/server";
import { decideApproval, getApprovalById } from "@/db";
import { requireFreshPermission, Permission } from "@/lib/auth/permissions";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_APPROVE);
  if (!auth.authorized) return auth.response!;
  const { id } = await params;
  const current = await getApprovalById(id);
  if (!current) {
    return NextResponse.json({ ok: false, error: "APPROVAL_NOT_FOUND" }, { status: 404 });
  }
  if (current.status !== "pending") {
    return NextResponse.json({ ok: false, error: "APPROVAL_ALREADY_DECIDED" }, { status: 409 });
  }

  if (!current.orderId || !["order_review", "erp_injection"].includes(current.type)) {
    return NextResponse.json({ ok: false, error: "UNSUPPORTED_APPROVAL_TARGET" }, { status: 403 });
  }
  const approvalResource = `orders/${current.orderId}/approve`;
  if (!(await hasSessionCapability(auth.session!, "orders.approve", approvalResource))) {
    return NextResponse.json({ ok: false, error: "APPROVAL_CAPABILITY_NOT_GRANTED" }, { status: 403 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    decision?: string;
    note?: string | null;
  };

  if (body.decision !== "approved" && body.decision !== "rejected") {
    return NextResponse.json({ ok: false, error: "INVALID_APPROVAL_DECISION" }, { status: 400 });
  }
  if (body.note !== undefined && body.note !== null && (typeof body.note !== "string" || body.note.length > 1000)) {
    return NextResponse.json({ ok: false, error: "INVALID_APPROVAL_NOTE" }, { status: 400 });
  }
  const decision = body.decision;
  const decidedBy = auth.session!.userId;
  const approval = await decideApproval(id, decision, decidedBy, body.note ?? undefined);
  if (!approval) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND_OR_ALREADY_DECIDED" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, approval });
}