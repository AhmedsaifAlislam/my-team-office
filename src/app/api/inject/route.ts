import { NextRequest, NextResponse } from "next/server";
import { createInjectionJob } from "@/lib/pipeline/process";
import { requireFreshPermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";
import { authorizeAgentCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_INJECT);
  if (!auth.authorized) return auth.response!;

  if (auth.session!.userType === "agent") {
    const agentId = await requireCanonicalAgentId(auth.session!.userId);
    const capability = await authorizeAgentCapability({
      agentId,
      capability: "bridge.jobs.write",
      resource: "bridge.jobs/erp_inject",
    });
    if (!capability.allowed) {
      return NextResponse.json({ ok: false, error: "BRIDGE_CAPABILITY_NOT_GRANTED" }, { status: 403 });
    }
  }

  const body = (await req.json().catch(() => ({}))) as { orderId?: string };
  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "MISSING_ORDER_ID" }, { status: 400 });
  }

  const result = await createInjectionJob(orderId, "human");
  return NextResponse.json({
    ok: !result.error,
    jobId: result.jobId ?? null,
    error: result.error ?? null,
  });
}