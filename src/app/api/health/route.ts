import { NextResponse } from "next/server";
import { db } from "@/db";
import { agents } from "@/db/schema";
import { getModelStatus } from "@/lib/llm";

export const dynamic = "force-dynamic";

export async function GET() {
  const [databaseCheck, modelCheck] = await Promise.allSettled([
    db.select({ id: agents.id }).from(agents).limit(1),
    getModelStatus(),
  ]);
  const databaseOk = databaseCheck.status === "fulfilled";
  const model = modelCheck.status === "fulfilled" ? modelCheck.value : { available: false };

  return NextResponse.json(
    {
      ok: databaseOk,
      database: databaseOk ? "ok" : "unavailable",
      model,
      timestamp: new Date().toISOString(),
    },
    {
      status: databaseOk ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
