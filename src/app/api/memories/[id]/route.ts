import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gt, isNull, ne, or } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, memoriesV2, memoryRevisionsV2 } from '@/db/schema';
import { requireFreshPermission, requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import { generateId } from '@/lib/utils';
import { hasSessionCapability } from '@/lib/governance/capabilities';

type Session = NonNullable<ReturnType<typeof requirePermission>['session']>;

async function getMemoryForActor(id: string, session: Session) {
  const [memory] = await db.select().from(memoriesV2).where(eq(memoriesV2.id, id)).limit(1);
  if (!memory) return { memory: null, forbidden: false };
  if (session.userType === 'owner' || session.userType === 'system') {
    return { memory, forbidden: false };
  }
  if (session.userType !== 'agent') return { memory: null, forbidden: true };
  const agentId = await requireCanonicalAgentId(session.userId);
  return { memory: memory.agentId === agentId ? memory : null, forbidden: memory.agentId !== agentId };
}


export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    if (!(await hasSessionCapability(auth.session!, 'memory.read', `memory/${id}`))) {
      return NextResponse.json({ ok: false, error: 'MEMORY_READ_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const access = await getMemoryForActor(id, auth.session!);
    if (access.forbidden) return NextResponse.json({ ok: false, error: 'MEMORY_SCOPE_FORBIDDEN' }, { status: 403 });
    if (!access.memory) return NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 });
    const revisions = await db.select().from(memoryRevisionsV2)
      .where(eq(memoryRevisionsV2.memoryId, id))
      .orderBy(desc(memoryRevisionsV2.createdAt))
      .limit(30);
    return NextResponse.json({ ok: true, memory: access.memory, revisions });
  } catch (error) {
    console.error('GET /api/memories/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Unable to load memory history' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'memory.write', `memory/${id}`))) {
      return NextResponse.json({ ok: false, error: 'MEMORY_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const access = await getMemoryForActor(id, session);
    if (access.forbidden) return NextResponse.json({ ok: false, error: 'MEMORY_SCOPE_FORBIDDEN' }, { status: 403 });
    if (!access.memory) return NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 });
    const current = access.memory;
    if (current.deletedAt) return NextResponse.json({ ok: false, error: 'MEMORY_DELETED' }, { status: 410 });

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const patch: Partial<typeof memoriesV2.$inferInsert> = { updatedAt: new Date().toISOString() };
    let nextContent = current.content;

    if (body.content !== undefined) {
      if (typeof body.content !== 'string' || !body.content.trim() || body.content.trim().length > 8000) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_CONTENT' }, { status: 400 });
      }
      nextContent = body.content.trim();
      patch.content = nextContent;
      const contentHash = createHash('sha256').update(nextContent).digest('hex');
      const [duplicate] = await db.select({ id: memoriesV2.id }).from(memoriesV2).where(and(
        eq(memoriesV2.agentId, current.agentId),
        eq(memoriesV2.contentHash, contentHash),
        eq(memoriesV2.visibility, 'private'),
        isNull(memoriesV2.deletedAt),
        or(isNull(memoriesV2.expiresAt), gt(memoriesV2.expiresAt, new Date().toISOString())),
        ne(memoriesV2.id, id),
      )).limit(1);
      if (duplicate) return NextResponse.json({ ok: false, error: 'MEMORY_DUPLICATE', existingId: duplicate.id }, { status: 409 });
      patch.contentHash = contentHash;
    }
    if (body.kind !== undefined) {
      if (typeof body.kind !== 'string' || !/^[a-z0-9_-]{2,40}$/i.test(body.kind.trim())) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_KIND' }, { status: 400 });
      }
      patch.kind = body.kind.trim().toLowerCase();
    }
    if (body.importance !== undefined) {
      const importance = Number(body.importance);
      if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_IMPORTANCE' }, { status: 400 });
      }
      patch.importance = importance;
    }
    if (body.tags !== undefined) {
      if (!Array.isArray(body.tags) || body.tags.some((tag) => typeof tag !== 'string' || tag.trim().length > 40)) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_TAGS' }, { status: 400 });
      }
      patch.tags = JSON.stringify([...new Set(body.tags.map((tag: string) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 12));
    }
    if (body.sourceRef !== undefined) {
      if (body.sourceRef !== null && typeof body.sourceRef !== 'string') {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_SOURCE_REF' }, { status: 400 });
      }
      patch.sourceRef = typeof body.sourceRef === 'string' ? body.sourceRef.trim().slice(0, 200) || null : null;
    }
    if (body.expiresAt !== undefined) {
      if (body.expiresAt === null || body.expiresAt === '') {
        patch.expiresAt = null;
      } else if (typeof body.expiresAt !== 'string' || Number.isNaN(new Date(body.expiresAt).getTime())) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_EXPIRY' }, { status: 400 });
      } else {
        const expiresAt = new Date(body.expiresAt).toISOString();
        if (expiresAt <= new Date().toISOString()) {
          return NextResponse.json({ ok: false, error: 'MEMORY_EXPIRY_MUST_BE_FUTURE' }, { status: 400 });
        }
        patch.expiresAt = expiresAt;
      }
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : null;
    const now = String(patch.updatedAt);
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(memoriesV2)
        .set(patch)
        .where(and(eq(memoriesV2.id, id), eq(memoriesV2.updatedAt, current.updatedAt), isNull(memoriesV2.deletedAt)))
        .returning();
      if (!row) return null;

      if (nextContent !== current.content) {
        await tx.insert(memoryRevisionsV2).values({
          id: generateId('memrev'),
          memoryId: id,
          agentId: current.agentId,
          revisedBy: session.userId,
          previousContent: current.content,
          newContent: nextContent,
          reason,
          createdAt: now,
        });
      }
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: session.userId,
        action: 'memory_updated',
        target: id,
        details: JSON.stringify({
          agentId: current.agentId,
          contentChanged: nextContent !== current.content,
          fields: Object.keys(body).filter((field) => field !== 'reason'),
          reason,
        }),
        createdAt: now,
      });
      return row;
    });

    if (!updated) return NextResponse.json({ ok: false, error: 'MEMORY_MODIFIED_CONCURRENTLY' }, { status: 409 });
    return NextResponse.json({ ok: true, memory: updated });
  } catch (error) {
    console.error('PATCH /api/memories/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Unable to update memory' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireFreshPermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const { id } = await context.params;
    const session = auth.session!;
    if (!(await hasSessionCapability(session, 'memory.write', `memory/${id}`))) {
      return NextResponse.json({ ok: false, error: 'MEMORY_CAPABILITY_NOT_GRANTED' }, { status: 403 });
    }
    const access = await getMemoryForActor(id, session);
    if (access.forbidden) return NextResponse.json({ ok: false, error: 'MEMORY_SCOPE_FORBIDDEN' }, { status: 403 });
    if (!access.memory) return NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 });
    const current = access.memory;
    if (current.deletedAt) return NextResponse.json({ ok: true, deleted: true, alreadyDeleted: true });

    const now = new Date().toISOString();
    const deleted = await db.transaction(async (tx) => {
      const [row] = await tx.update(memoriesV2)
        .set({ deletedAt: now, updatedAt: now })
        .where(and(eq(memoriesV2.id, id), eq(memoriesV2.updatedAt, current.updatedAt), isNull(memoriesV2.deletedAt)))
        .returning();
      if (!row) return null;
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: session.userId,
        action: 'memory_deleted',
        target: id,
        details: JSON.stringify({ agentId: current.agentId, contentHash: current.contentHash }),
        createdAt: now,
      });
      return row;
    });

    if (!deleted) return NextResponse.json({ ok: false, error: 'MEMORY_MODIFIED_CONCURRENTLY' }, { status: 409 });
    return NextResponse.json({ ok: true, deleted: true, memory: { id, deletedAt: now } });
  } catch (error) {
    console.error('DELETE /api/memories/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'Unable to delete memory' }, { status: 500 });
  }
}
