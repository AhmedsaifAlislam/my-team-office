import { NextResponse } from "next/server";
import { generateWeeklyReflection } from "@/lib/pipeline/process";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  try {
    const text = await generateWeeklyReflection();
    return NextResponse.json({ ok: true, text });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
