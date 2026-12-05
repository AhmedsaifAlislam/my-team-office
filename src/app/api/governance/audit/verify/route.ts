import { NextRequest, NextResponse } from "next/server";
import { verifyAuditChain } from "@/db";
import { requireOwner } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requireOwner(req);
  if (!auth.authorized) return auth.response!;

  const result = await verifyAuditChain();
  return NextResponse.json(
    { ok: result.valid, verification: result },
    { status: result.valid ? 200 : 409 },
  );
}
