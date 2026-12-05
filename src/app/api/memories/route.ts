import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { agents, auditLogV2, memoriesV2 } from "@/db/schema";
import { requirePermission, Permission, sessionHasPermission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";
import { generateId } from "@/lib/utils";

export const dynamic = "force-dynamic";

function isPrivileged(session: NonNullable<ReturnType<typeof requirePermission>["session"]>) {
  return session.userType === "owner" ||
    session.userType === "system" ||
    sessionHasPermission(session, Permission.CAN_MANAGE_AGENTS);
}

function parseTags(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 30) return null;
  if (value.some((tag) => typeof tag !== "string" || !tag.trim() || tag.length > 48)) return null;
  return [...new Set(value.map((tag) => (tag as string).trim()))];
}

function normalizeDate(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const privileged = isPrivileged(session);
    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    const requestedAgentId = req.nextUrl.searchParams.get("agentId");
    const agentId = requestedAgentId
      ? await requireCanonicalAgentId(requestedAgentId)
      : sessionAgentId ?? "ops";

    if (!privileged && agentId !== sessionAgentId) {
      return NextResponse.json({ ok: false, error: "MEMORY_SCOPE_FORBIDDEN" }, { status: 403 });
    }

    const requested = Number(req.nextUrl.searchParams.get("limit") || 20);
    const limit = Number.isFinite(requested) ? Math.min(100, Math.max(1, Math.floor(requested))) : 20;
    const scope = req.nextUrl.searchParams.get("scope");
    const projectId = req.nextUrl.searchParams.get("projectId");
    const now = new Date().toISOString();

    const accessibleScopes = [
      and(eq(memoriesV2.scope, "agent_private"), eq(memoriesV2.agentId, agentId)),
      eq(memoriesV2.scope, "team_shared"),
    ];
    if (privileged && projectId) {
      accessibleScopes.push(and(eq(memoriesV2.scope, "project"), eq(memoriesV2.projectId, projectId))!);
    }

    const filteredScopes = scope
      ? accessibleScopes.filter((condition, index) => {
          if (scope === "agent_private") return index === 0;
          if (scope === "team_shared") return index === 1;
          if (scope === "project") return index === 2;
          return false;
        })
      : accessibleScopes;

    if (!filteredScopes.length) {
      return NextResponse.json({ ok: true, agentId, memories: [], canManageShared: privileged });
    }

    const memories = await db.select().from(memoriesV2)
      .where(and(
        or(...filteredScopes),
        eq(memoriesV2.status, "active"),
        isNull(memoriesV2.deletedAt),
        or(isNull(memoriesV2.expiresAt), gt(memoriesV2.expiresAt, now)),
      ))
      .orderBy(desc(memoriesV2.importance), desc(memoriesV2.createdAt))
      .limit(limit);

    if (memories.length) {
      await Promise.all(memories.map((memory) =>
        db.update(memoriesV2).set({ lastAccessedAt: now }).where(eq(memoriesV2.id, memory.id))
      ));
    }

    return NextResponse.json({ ok: true, agentId, memories, canManageShared: privileged });
  } catch (error) {
    console.error("GET /api/memories error:", error);
    return NextResponse.json({ ok: false, error: "Unable to resolve memory scope" }, { status: 404 });
  }
}

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const session = auth.session!;
    const privileged = isPrivileged(session);
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const scope = body.scope === undefined ? "agent_private" : body.scope;
    if (!["agent_private", "team_shared", "project"].includes(String(scope))) {
      return NextResponse.json({ ok: false, error: "INVALID_MEMORY_SCOPE" }, { status: 400 });
    }

    const content = typeof body.content === "string" ? body.content.trim() : "";
    if (!content || content.length > 10000) {
      return NextResponse.json({ ok: false, error: "INVALID_MEMORY_CONTENT" }, { status: 400 });
    }
    const kind = typeof body.kind === "string" && body.kind.trim() ? body.kind.trim().slice(0, 64) : "note";
    const importance = body.importance === undefined ? 5 : Number(body.importance);
    if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
      return NextResponse.json({ ok: false, error: "INVALID_MEMORY_IMPORTANCE" }, { status: 400 });
    }
    const tags = body.tags === undefined ? [] : parseTags(body.tags);
    if (!tags) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_TAGS" }, { status: 400 });

    const expiresAt = normalizeDate(body.expiresAt);
    if (expiresAt === undefined) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_EXPIRY" }, { status: 400 });

    let metadata: Record<string, unknown> = {};
    if (body.metadata !== undefined) {
      if (!body.metadata || typeof body.metadata !== "object" || Array.isArray(body.metadata)) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_METADATA" }, { status: 400 });
      }
      metadata = body.metadata as Record<string, unknown>;
      if (JSON.stringify(metadata).length > 4000) {
        return NextResponse.json({ ok: false, error: "MEMORY_METADATA_TOO_LARGE" }, { status: 400 });
      }
    }

    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    if (session.userType === "agent" && scope !== "agent_private") {
      return NextResponse.json({ ok: false, error: "SHARED_MEMORY_REQUIRES_MANAGER" }, { status: 403 });
    }
    if (scope !== "agent_private" && !privileged) {
      return NextResponse.json({ ok: false, error: "SHARED_MEMORY_REQUIRES_MANAGER" }, { status: 403 });
    }

    let agentId = sessionAgentId ?? "owner";
    if (scope === "agent_private") {
      if (session.userType === "agent") {
        agentId = sessionAgentId!;
      } else if (privileged && typeof body.agentId === "string" && body.agentId.trim()) {
        agentId = await requireCanonicalAgentId(body.agentId.trim());
      } else {
        agentId = "ops";
      }
      const [targetAgent] = await db.select({ id: agents.id }).from(agents).where(eq(agents.id, agentId)).limit(1);
      if (!targetAgent) return NextResponse.json({ ok: false, error: "MEMORY_AGENT_NOT_FOUND" }, { status: 422 });
    }

    const projectId = scope === "project" && typeof body.projectId === "string" && body.projectId.trim()
      ? body.projectId.trim().slice(0, 128)
      : null;
    if (scope === "project" && !projectId) {
      return NextResponse.json({ ok: false, error: "PROJECT_ID_REQUIRED" }, { status: 400 });
    }

    const source = typeof body.source === "string" && body.source.trim()
      ? body.source.trim().slice(0, 80)
      : "manual";
    const sourceRef = typeof body.sourceRef === "string" ? body.sourceRef.trim().slice(0, 500) || null : null;
    const now = new Date().toISOString();
    const memory = {
      id: generateId("mem"),
      agentId,
      scope: String(scope),
      projectId,
      kind,
      content,
      importance,
      embedding: null,
      orderId: typeof body.orderId === "string" ? body.orderId.trim() || null : null,
      source,
      sourceRef,
      tags: JSON.stringify(tags),
      metadata: JSON.stringify(metadata),
      status: "active",
      supersedesId: null,
      expiresAt: expiresAt ?? null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: null,
    };

    await db.transaction(async (tx) => {
      await tx.insert(memoriesV2).values(memory);
      await tx.insert(auditLogV2).values({
        id: generateId("audit"),
        actor: sessionAgentId ?? session.userId,
        action: "memory_created",
        target: memory.id,
        details: JSON.stringify({ scope, agentId, projectId, source, sourceRef }),
        createdAt: now,
      });
    });

    return NextResponse.json({ ok: true, memory }, { status: 201 });
  } catch (error) {
    console.error("POST /api/memories error:", error);
    return NextResponse.json({ ok: false, error: "Unable to create memory" }, { status: 500 });
  }
}
