import { NextResponse } from "next/server";
import { getModelStatus } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  const model = await getModelStatus();
  return NextResponse.json({ ok: true, model });
}
