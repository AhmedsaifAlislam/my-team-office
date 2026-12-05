import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { auditLogV2, memoriesV2 } from "@/db/schema";
import { requirePermission, Permission, sessionHasPermission } from "@/lib/auth/permissions";
import { requireCanonicalAgentId } from "@/lib/auth/identity";
import { generateId } from "@/lib/utils";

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

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const [current] = await db.select().from(memoriesV2).where(eq(memoriesV2.id, id)).limit(1);
    if (!current || current.deletedAt || current.status !== "active") {
      return NextResponse.json({ ok: false, error: "MEMORY_NOT_FOUND" }, { status: 404 });
    }

    const session = auth.session!;
    const privileged = isPrivileged(session);
    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    if (!privileged && (current.scope !== "agent_private" || current.agentId !== sessionAgentId)) {
      return NextResponse.json({ ok: false, error: "MEMORY_SCOPE_FORBIDDEN" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const patch: Partial<typeof memoriesV2.$inferInsert> = { updatedAt: new Date().toISOString() };

    if (body.content !== undefined) {
      if (typeof body.content !== "string" || !body.content.trim() || body.content.length > 10000) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_CONTENT" }, { status: 400 });
      }
    }
    if (body.kind !== undefined) {
      if (typeof body.kind !== "string" || !body.kind.trim()) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_KIND" }, { status: 400 });
      }
      patch.kind = body.kind.trim().slice(0, 64);
    }
    if (body.importance !== undefined) {
      const importance = Number(body.importance);
      if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_IMPORTANCE" }, { status: 400 });
      }
      patch.importance = importance;
    }
    if (body.tags !== undefined) {
      const tags = parseTags(body.tags);
      if (!tags) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_TAGS" }, { status: 400 });
      patch.tags = JSON.stringify(tags);
    }
    if (body.expiresAt !== undefined) {
      const expiresAt = normalizeDate(body.expiresAt);
      if (expiresAt === undefined) return NextResponse.json({ ok: false, error: "INVALID_MEMORY_EXPIRY" }, { status: 400 });
      patch.expiresAt = expiresAt;
    }
    if (body.metadata !== undefined) {
      if (!body.metadata || typeof body.metadata !== "object" || Array.isArray(body.metadata)) {
        return NextResponse.json({ ok: false, error: "INVALID_MEMORY_METADATA" }, { status: 400 });
      }
      const serialized = JSON.stringify(body.metadata);
      if (serialized.length > 4000) return NextResponse.json({ ok: false, error: "MEMORY_METADATA_TOO_LARGE" }, { status: 400 });
      patch.metadata = serialized;
    }

    const now = String(patch.updatedAt);
    const contentChanged = typeof body.content === "string" && body.content.trim() !== current.content;
    const result = await db.transaction(async (tx) => {
      let memory: typeof memoriesV2.$inferSelect | undefined;
      if (contentChanged) {
        await tx.update(memoriesV2).set({ status: "superseded", updatedAt: now })
          .where(eq(memoriesV2.id, current.id));
        const replacement = {
          ...current,
          ...patch,
          id: generateId("mem"),
          content: (body.content as string).trim(),
          source: "correction",
          sourceRef: current.sourceRef ?? current.id,
          status: "active",
          supersedesId: current.id,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          lastAccessedAt: null,
        };
        const [created] = await tx.insert(memoriesV2).values(replacement).returning();
        memory = created;
      } else {
        const [updated] = await tx.update(memoriesV2).set(patch)
          .where(eq(memoriesV2.id, current.id)).returning();
        memory = updated;
      }

      await tx.insert(auditLogV2).values({
        id: generateId("audit"),
        actor: sessionAgentId ?? session.userId,
        action: contentChanged ? "memory_corrected" : "memory_updated",
        target: current.id,
        details: JSON.stringify({ replacementId: contentChanged ? memory.id : null, fields: Object.keys(body) }),
        createdAt: now,
      });
      return memory;
    });

    return NextResponse.json({ ok: true, memory: result, supersededMemoryId: contentChanged ? current.id : null });
  } catch (error) {
    console.error("PATCH /api/memories/[id] error:", error);
    return NextResponse.json({ ok: false, error: "Unable to update memory" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const [current] = await db.select().from(memoriesV2).where(eq(memoriesV2.id, id)).limit(1);
    if (!current || current.deletedAt || current.status !== "active") {
      return NextResponse.json({ ok: false, error: "MEMORY_NOT_FOUND" }, { status: 404 });
    }

    const session = auth.session!;
    const privileged = isPrivileged(session);
    const sessionAgentId = session.userType === "agent"
      ? await requireCanonicalAgentId(session.userId)
      : null;
    if (!privileged && (current.scope !== "agent_private" || current.agentId !== sessionAgentId)) {
      return NextResponse.json({ ok: false, error: "MEMORY_SCOPE_FORBIDDEN" }, { status: 403 });
    }

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.update(memoriesV2).set({ status: "archived", deletedAt: now, updatedAt: now })
        .where(eq(memoriesV2.id, current.id));
      await tx.insert(auditLogV2).values({
        id: generateId("audit"),
        actor: sessionAgentId ?? session.userId,
        action: "memory_archived",
        target: current.id,
        details: JSON.stringify({ scope: current.scope, agentId: current.agentId }),
        createdAt: now,
      });
    });

    return NextResponse.json({ ok: true, archived: true, memoryId: current.id });
  } catch (error) {
    console.error("DELETE /api/memories/[id] error:", error);
    return NextResponse.json({ ok: false, error: "Unable to archive memory" }, { status: 500 });
  }
}
