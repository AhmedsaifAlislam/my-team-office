import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db, getMemories } from "@/db";
import { agents, auditLogV2, memoriesV2 } from "@/db/schema";
import { generateId } from "@/lib/utils";
import { requireFreshPermission, requirePermission, Permission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";
import { hasSessionCapability } from "@/lib/governance/capabilities";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'memory.read', 'memory/private'))) {
      return NextResponse.json({ ok: false, error: 'MEMORY_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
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

export async function POST(req: NextRequest) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'memory.write', 'memory/private'))) {
      return NextResponse.json({ ok: false, error: 'MEMORY_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const requestedAgentId = typeof body.agentId === "string" ? body.agentId.trim() : "";
    const agentId = sessionAgentId ?? (requestedAgentId ? await requireCanonicalAgentId(requestedAgentId) : "");
    if (!agentId) return NextResponse.json({ ok: false, error: "AGENT_ID_REQUIRED" }, { status: 400 });
    if (session.userType !== "owner" && session.userType !== "system" && agentId !== sessionAgentId) {
      return NextResponse.json({ ok: false, error: "MEMORY_SCOPE_FORBIDDEN" }, { status: 403 });
    }

    const [agent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).limit(1);
    if (!agent) return NextResponse.json({ ok: false, error: "AGENT_NOT_FOUND" }, { status: 404 });

    const kind = typeof body.kind === "string" ? body.kind.trim().toLowerCase() : "observation";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!/^[a-z0-9_-]{2,40}$/.test(kind)) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_KIND" }, { status: 400 });
    if (!content) return NextResponse.json({ ok: false, error: "MEMORY_CONTENT_REQUIRED" }, { status: 400 });
    if (content.length > 8000) return NextResponse.json({ ok: false, error: "MEMORY_CONTENT_TOO_LONG", maxLength: 8000 }, { status: 400 });

    const importance = body.importance === undefined ? 5 : Number(body.importance);
    if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
      return NextResponse.json({ ok: false, error: "INVALID_MEMORY_IMPORTANCE" }, { status: 400 });
    }
    const source = typeof body.source === "string" ? body.source.trim().toLowerCase() : "manual";
    if (!["manual", "conversation", "task", "decision", "observation", "system"].includes(source)) {
      return NextResponse.json({ ok: false, error: "INVALID_MEMORY_SOURCE" }, { status: 400 });
    }
    const sourceRef = typeof body.sourceRef === "string" ? body.sourceRef.trim().slice(0, 200) || null : null;
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.trim().toLowerCase()).filter(Boolean).slice(0, 12)
      : [];
    if (tags.some((tag) => tag.length > 40)) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_TAG" }, { status: 400 });

    let expiresAt: string | null = null;
    if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
      if (typeof body.expiresAt !== "string" || Number.isNaN(new Date(body.expiresAt).getTime())) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_EXPIRY" }, { status: 400 });
      }
      expiresAt = new Date(body.expiresAt).toISOString();
      if (expiresAt <= new Date().toISOString()) {
        return NextResponse.json({ ok: false, error: "MEMORY_EXPIRY_MUST_BE_FUTURE" }, { status: 400 });
      }
    }

    const now = new Date().toISOString();
    const id = generateId("mem");
    const contentHash = createHash("sha256").update(content).digest("hex");
    const [duplicate] = await db.select({ id: memoriesV2.id }).from(memoriesV2).where(and(
      eq(memoriesV2.agentId, agentId),
      eq(memoriesV2.contentHash, contentHash),
      eq(memoriesV2.visibility, "private"),
      isNull(memoriesV2.deletedAt),
      or(isNull(memoriesV2.expiresAt), gt(memoriesV2.expiresAt, new Date().toISOString())),
    )).limit(1);
    if (duplicate) return NextResponse.json({ ok: false, error: "MEMORY_DUPLICATE", existingId: duplicate.id }, { status: 409 });
    const memory = {
      id, agentId, kind, content, importance, source, sourceRef,
      visibility: "private", tags: JSON.stringify(tags), contentHash,
      expiresAt, deletedAt: null, createdAt: now, updatedAt: now,
      lastAccessedAt: null, embedding: null,
      orderId: typeof body.orderId === "string" ? body.orderId.trim() || null : null,
    };

    await db.transaction(async (tx) => {
      await tx.insert(memoriesV2).values(memory);
      await tx.insert(auditLogV2).values({
        id: generateId("audit"),
        actor: session.userId,
        action: "memory_created",
        target: id,
        details: JSON.stringify({ agentId, kind, source, sourceRef, importance, tags }),
        createdAt: now,
      });
    });

    return NextResponse.json({ ok: true, memory }, { status: 201 });
  } catch (error) {
    console.error("POST /api/memories error:", error);
    return NextResponse.json({ ok: false, error: "Unable to create memory" }, { status: 500 });
  }
}
