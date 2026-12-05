import { NextResponse } from "next/server";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { getModelStatus } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [model] = await Promise.all([
      getModelStatus(),
      db.select({ id: agents.id }).from(agents).limit(1),
    ]);
    return NextResponse.json(
      { ok: true, database: "ok", model, timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false, database: "unavailable", timestamp: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
