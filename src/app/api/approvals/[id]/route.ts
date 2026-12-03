import { NextRequest, NextResponse } from "next/server";
import { decideApproval } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as {
    decision?: string;
    note?: string | null;
  };

  const decision = body.decision === "approved" ? "approved" : "rejected";
  const approval = decideApproval(id, decision, body.note ?? null);
  if (!approval) {
    return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, approval });
}
