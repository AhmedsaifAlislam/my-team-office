import { NextRequest, NextResponse } from "next/server";
import { getMemories } from "@/db";
import { requirePermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const requestedAgentId = req.nextUrl.searchParams.get("agentId");
    const requested = Number(req.nextUrl.searchParams.get("limit") || 12);
    const limit = Number.isFinite(requested) ? Math.min(50, Math.max(1, requested)) : 12;
    const isPrivilegedReader = session.userType === "owner" || session.userType === "system";

    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const agentId = requestedAgentId
      ? await requireCanonicalAgentId(requestedAgentId)
      : sessionAgentId ?? "ops";

    // Agent sessions can read only their own private memory. Owner/system
    // sessions may explicitly inspect another agent's memory.
    if (!isPrivilegedReader && agentId !== sessionAgentId) {
      return NextResponse.json({ ok: false, error: "MEMORY_SCOPE_FORBIDDEN" }, { status: 403 });
    }

    const memories = await getMemories(agentId, limit);
    return NextResponse.json({ ok: true, agentId, memories });
  } catch (error) {
    console.error("GET /api/memories error:", error);
    return NextResponse.json({ ok: false, error: "Unable to resolve memory scope" }, { status: 404 });
  }
}
