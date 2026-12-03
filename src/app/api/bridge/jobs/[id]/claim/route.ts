import { NextRequest, NextResponse } from "next/server";
import { claimBridgeJob, getBridgeToken } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const token = req.headers.get("x-bridge-token");
  if (!token || token !== getBridgeToken()) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id } = await params;
  const job = claimBridgeJob(id);
  if (!job) {
    return NextResponse.json(
      { ok: false, error: "ALREADY_CLAIMED_OR_NOT_FOUND" },
      { status: 409 },
    );
  }

  return NextResponse.json({ ok: true, job });
}
