import { NextResponse } from "next/server";
import { generateDailyBrief } from "@/lib/pipeline/process";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST(req: Request) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_TRIGGER_AUTONOMOUS);
  if (!auth.authorized) return auth.response!;
  if (!(await hasSessionCapability(auth.session!, 'runtime.trigger', 'runtime/brief'))) {
    return NextResponse.json({ ok: false, error: 'RUNTIME_CAPABILITY_NOT_GRANTED' }, { status: 403 });
  }

  try {
    const text = await generateDailyBrief();
    return NextResponse.json({ ok: true, text });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}