import { withApiMetrics } from '@/lib/observability/withApiMetrics';
import { NextRequest, NextResponse } from "next/server";
import { claimBridgeJob, getBridgeJobById } from "@/db";
import { authorizeBridgeJobAccess } from "@/lib/governance/bridgeAccess";

export const dynamic = "force-dynamic";

async function pOSTHandler(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await getBridgeJobById(id);
  if (!existing) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  const denied = await authorizeBridgeJobAccess(req, "write", existing.type);
  if (denied) return denied;
  const job = await claimBridgeJob(id);
  if (!job) return NextResponse.json({ ok: false, error: "ALREADY_CLAIMED_OR_NOT_FOUND" }, { status: 409 });
  return NextResponse.json({ ok: true, job });
}


export const POST = withApiMetrics(pOSTHandler);
