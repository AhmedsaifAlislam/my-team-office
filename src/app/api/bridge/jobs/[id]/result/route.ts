import { NextRequest, NextResponse } from "next/server";
import { completeBridgeJob, getBridgeJobById } from "@/db";
import { handleInjectionResult, handleMaintenanceResult } from "@/lib/pipeline/process";
import { verifyBridgeTokenHeader } from "@/lib/auth/bridge";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Bridge token authentication
  const bridgeResult = await verifyBridgeTokenHeader(req);
  if (!bridgeResult.valid) {
    // Also allow authenticated agents with bridge permissions
    const auth = requirePermission(req as any, Permission.CAN_MANAGE_BRIDGE);
    if (!auth.authorized) return auth.response!;
  }

  const { id } = await params;
  const job = await getBridgeJobById(id);
  if (!job) return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
  if (job.status !== 'claimed') {
    return NextResponse.json({ ok: false, error: "JOB_NOT_CLAIMED" }, { status: 409 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    result?: Record<string, unknown>;
    error?: string | null;
    claimToken?: string;
  };
  if (typeof body.claimToken !== 'string' || !/^[a-f0-9]{64}$/i.test(body.claimToken)) {
    return NextResponse.json({ ok: false, error: "CLAIM_TOKEN_REQUIRED" }, { status: 401 });
  }

  const result = body.result ?? {};
  const error = body.error ?? null;
  if (JSON.stringify(result).length > 200_000) {
    return NextResponse.json({ ok: false, error: "RESULT_TOO_LARGE" }, { status: 413 });
  }

  const completed = await completeBridgeJob(id, body.claimToken, result, error);
  if (!completed) {
    return NextResponse.json({ ok: false, error: "CLAIM_INVALID_OR_EXPIRED" }, { status: 409 });
  }

  if (job.type === "erp_inject") {
    let jobPayload: Record<string, unknown> = {};
    try { jobPayload = JSON.parse(job.payload || '{}') as Record<string, unknown>; } catch { jobPayload = {}; }
    const resultOrderId = typeof result.orderId === 'string' ? result.orderId : null;
    const payloadOrderId = typeof jobPayload.orderId === 'string' ? jobPayload.orderId : null;
    const normalizedResult = { ...result, orderId: resultOrderId ?? payloadOrderId ?? undefined };
    const order = await handleInjectionResult(id, normalizedResult as Parameters<typeof handleInjectionResult>[1]);
    const orderId = order?.id ?? resultOrderId ?? payloadOrderId;
    const eventType = !error && (result as { success?: boolean }).success === true ? 'order_injected' : 'order_failed';
    await emitAutonomousEvent(eventType, { orderId, jobId: id, error }, `bridge-result:${id}`).catch((eventError) => console.error('[bridge] runtime event enqueue failed', eventError));
  } else if (job.type === "maintenance_analyze") {
    await handleMaintenanceResult(id, result as Parameters<typeof handleMaintenanceResult>[1]);
  }

  return NextResponse.json({ ok: true });
}