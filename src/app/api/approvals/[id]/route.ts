import { NextRequest, NextResponse } from "next/server";
import { getApprovalById } from "@/db";
import { requireFreshPermission, Permission } from "@/lib/auth/permissions";
import { decideApprovalViaBroker } from "@/lib/governance/approvalBroker";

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

  const result = await decideApprovalViaBroker({
    approval: current,
    principal: auth.session!,
    decision: body.decision,
    note: body.note ?? undefined,
  });

  if (!result.ok) {
    const status = result.reason === "APPROVAL_EXPIRED" ? 410
      : result.reason === "APPROVAL_RISK_INVALID" ? 422
      : result.reason === "UNSUPPORTED_APPROVAL_TARGET" || result.reason === "APPROVAL_CAPABILITY_NOT_GRANTED" || result.reason === "APPROVAL_RISK_UNDERCLASSIFIED" ? 403
      : 409;
    return NextResponse.json({ ok: false, error: result.reason }, { status });
  }

  return NextResponse.json({ ok: true, approval: result.approval });
}
