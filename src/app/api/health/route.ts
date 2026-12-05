import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Public liveness endpoint: never disclose model/provider configuration here.
export async function GET() {
  return NextResponse.json({ ok: true, service: "my-team-office" });
}
