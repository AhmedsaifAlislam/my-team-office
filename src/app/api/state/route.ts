import { NextResponse } from "next/server";
import { getState } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  return NextResponse.json({ ok: true, state: await getState() });
}