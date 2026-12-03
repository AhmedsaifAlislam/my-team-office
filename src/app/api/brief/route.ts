import { NextResponse } from "next/server";
import { generateDailyBrief } from "@/lib/pipeline/process";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST() {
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
