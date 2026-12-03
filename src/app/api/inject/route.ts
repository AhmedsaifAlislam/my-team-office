import { NextRequest, NextResponse } from "next/server";
import { createInjectionJob } from "@/lib/pipeline/process";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { orderId?: string };
  const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "MISSING_ORDER_ID" }, { status: 400 });
  }

  const result = createInjectionJob(orderId, "human");
  return NextResponse.json({
    ok: !result.error,
    jobId: result.jobId ?? null,
    error: result.error ?? null,
  });
}
