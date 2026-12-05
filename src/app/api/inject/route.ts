import { NextRequest, NextResponse } from "next/server";
import { createInjectionJob } from "@/lib/pipeline/process";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_INJECT);
  if (!auth.authorized) return auth.response!;

  const body = (await req.json().catch(() => ({}))) as { orderId?: string };
  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "MISSING_ORDER_ID" }, { status: 400 });
  }

  const session = auth.session!;
  let actor: string;
  if (session.userType === "owner") {
    actor = "human";
  } else if (session.userType === "system") {
    actor = "system";
  } else if (session.userType === "agent") {
    const canonicalAgentId = await requireCanonicalAgentId(session.userId).catch(() => null);
    if (!canonicalAgentId) return NextResponse.json({ ok: false, error: "UNKNOWN_AGENT_IDENTITY" }, { status: 403 });
    actor = `agent:${canonicalAgentId}`;
  } else {
    return NextResponse.json({ ok: false, error: "INJECTION_ACTOR_FORBIDDEN" }, { status: 403 });
  }
  const result = await createInjectionJob(orderId, actor);
  return NextResponse.json({
    ok: !result.error,
    jobId: result.jobId ?? null,
    error: result.error ?? null,
  });
}