import { NextRequest, NextResponse } from "next/server";
import { createInjectionJob } from "@/lib/pipeline/process";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { emitAutonomousEvent } from '@/lib/runtime/eventBus';

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_INJECT);
  if (!auth.authorized) return auth.response!;

  const body = (await req.json().catch(() => ({}))) as { orderId?: string };
  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "MISSING_ORDER_ID" }, { status: 400 });
  }

  const result = await createInjectionJob(orderId, "human");
  const eventType = result.error ? 'order_failed' : 'order_injection_queued';
  await emitAutonomousEvent(eventType, { orderId, jobId: result.jobId ?? null, error: result.error ?? null }, `inject:${orderId}:${result.jobId ?? 'failed'}`).catch((error) => console.error('[inject] event enqueue failed', error));
  return NextResponse.json({
    ok: !result.error,
    jobId: result.jobId ?? null,
    error: result.error ?? null,
  });
}