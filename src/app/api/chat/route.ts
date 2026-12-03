import { NextRequest, NextResponse } from "next/server";
import { chatWithAgent } from "@/lib/agents/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as {
    agentId?: string;
    channelId?: string;
    message?: string;
  };

  const agentId = typeof body.agentId === "string" ? body.agentId : "ops";
  const channelId = typeof body.channelId === "string" ? body.channelId : "team";
  const message = typeof body.message === "string" ? body.message.trim() : "";

  if (!message) {
    return NextResponse.json({ ok: false, error: "EMPTY_MESSAGE" }, { status: 400 });
  }

  try {
    const result = await chatWithAgent({ agentId, channelId, message });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
