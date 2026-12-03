import { NextRequest, NextResponse } from "next/server";
import { getBridgeJobs, getBridgeToken, getPendingBridgeJobs } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.headers.get("x-bridge-token");
  if (!token || token !== getBridgeToken()) {
    return NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  const type = req.nextUrl.searchParams.get("type");
  const jobs =
    type === "erp_inject" || type === "maintenance_analyze"
      ? getBridgeJobs(type, 20)
      : getPendingBridgeJobs(20);

  return NextResponse.json({ ok: true, jobs });
}
