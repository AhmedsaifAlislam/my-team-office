import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { requireCanonicalAgentId } from '@/lib/auth/identity';
import {
  createMemoryRecord,
  listReadableMemories,
  parseTags,
  retrieveAgentMemories,
  MEMORY_KINDS,
  MEMORY_SCOPES,
  MEMORY_SOURCES,
  type MemoryKind,
  type MemoryScope,
  type MemorySource,
} from '@/lib/memory/service';
import { resolveMemoryActorContext } from '@/lib/memory/access';

export const dynamic = 'force-dynamic';

function parseTagsInput(value: unknown): string[] | null {
  const values = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];
  if (values.length > 20 || values.some((item) => typeof item !== 'string')) return null;
  return [...new Set(values.map((item) => String(item).trim()).filter(Boolean))]
    .map((item) => item.slice(0, 50));
}

function normalizeRetention(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return undefined;
  return date.toISOString();
}

function containsCredentialLikeText(value: string): boolean {
  return /(?:password|passcode|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret)\s*[:=]\s*\S+/i.test(value)
    || /\bsk-[A-Za-z0-9]{20,}\b/.test(value)
    || /\bAIza[0-9A-Za-z_-]{30,}\b/.test(value);
}

export async function GET(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const requestedAgentId = req.nextUrl.searchParams.get('agentId');
    const actor = await resolveMemoryActorContext(auth.session!, requestedAgentId);
    const scopeValue = req.nextUrl.searchParams.get('scope');
    const scope = scopeValue && MEMORY_SCOPES.includes(scopeValue as MemoryScope)
      ? scopeValue as MemoryScope
      : undefined;
    if (scopeValue && !scope) return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_SCOPE' }, { status: 400 });

    const query = (req.nextUrl.searchParams.get('q') ?? '').trim();
    if (query.length > 500) return NextResponse.json({ ok: false, error: 'MEMORY_QUERY_TOO_LONG' }, { status: 400 });
    const requested = Number(req.nextUrl.searchParams.get('limit') || 100);
    const limit = Number.isFinite(requested) ? Math.min(200, Math.max(1, Math.floor(requested))) : 100;

    if (query) {
      const result = await retrieveAgentMemories({
        agentId: actor.agentId,
        isOwner: actor.isOwner,
        canManageShared: actor.canManageShared,
        projectIds: actor.projectIds,
        actorId: actor.actorId,
        requestedAgentId: requestedAgentId ? actor.agentId : null,
      }, query, { limit: Math.min(limit, 12), scope });
      return NextResponse.json({ ok: true, agentId: actor.agentId, isOwner: actor.isOwner, canManageShared: actor.canManageShared, projectIds: actor.projectIds, memories: result.memories, context: result.context });
    }

    const rows = await listReadableMemories({
      agentId: actor.agentId,
      isOwner: actor.isOwner,
      canManageShared: actor.canManageShared,
      projectIds: actor.projectIds,
      requestedAgentId: requestedAgentId ? actor.agentId : null,
    }, { limit, scope });

    const memories = rows.map((memory) => ({
      ...memory,
      tags: parseTags(memory.tags),
      provenance: (() => {
        try { return JSON.parse(memory.provenance); } catch { return {}; }
      })(),
    }));
    return NextResponse.json({ ok: true, agentId: actor.agentId, isOwner: actor.isOwner, canManageShared: actor.canManageShared, projectIds: actor.projectIds, memories });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes('FORBIDDEN') ? 403 : 500;
    return NextResponse.json({ ok: false, error: message || 'MEMORY_READ_FAILED' }, { status });
  }
}

export async function POST(req: NextRequest) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return auth.response!;

  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const actor = await resolveMemoryActorContext(auth.session!);
    const scope = (body.scope ?? 'agent_private') as MemoryScope;
    if (!MEMORY_SCOPES.includes(scope)) return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_SCOPE' }, { status: 400 });

    const content = typeof body.content === 'string' ? body.content.trim() : '';
    if (!content || content.length > 5000) {
      return NextResponse.json({ ok: false, error: 'MEMORY_CONTENT_REQUIRED_OR_TOO_LONG' }, { status: 400 });
    }
    if (containsCredentialLikeText(content)) {
      return NextResponse.json({ ok: false, error: 'MEMORY_CREDENTIALS_NOT_ALLOWED' }, { status: 400 });
    }

    const kind = body.kind ?? 'fact';
    if (typeof kind !== 'string' || !MEMORY_KINDS.includes(kind as MemoryKind)) {
      return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_KIND' }, { status: 400 });
    }
    const importance = Number(body.importance ?? 5);
    if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
      return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_IMPORTANCE' }, { status: 400 });
    }

    const tags = parseTagsInput(body.tags);
    if (!tags) return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_TAGS' }, { status: 400 });
    const source = body.source ?? 'manual';
    if (typeof source !== 'string' || !MEMORY_SOURCES.includes(source as MemorySource)) {
      return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_SOURCE' }, { status: 400 });
    }
    if (source !== 'manual' && !actor.isOwner) {
      return NextResponse.json({ ok: false, error: 'MEMORY_SOURCE_OVERRIDE_FORBIDDEN' }, { status: 403 });
    }
    const retentionUntil = normalizeRetention(body.retentionUntil);
    if (retentionUntil === undefined) return NextResponse.json({ ok: false, error: 'INVALID_RETENTION_DATE' }, { status: 400 });

    let memoryOwnerId = actor.agentId;
    if (scope === 'agent_private' && actor.isOwner && typeof body.agentId === 'string') {
      memoryOwnerId = await requireCanonicalAgentId(body.agentId);
    }
    if (scope === 'team_shared' && !actor.canManageShared) {
      return NextResponse.json({ ok: false, error: 'SHARED_MEMORY_WRITE_FORBIDDEN' }, { status: 403 });
    }

    const projectId = scope === 'project' && typeof body.projectId === 'string'
      ? body.projectId.trim().slice(0, 180)
      : null;
    if (scope === 'project') {
      if (!projectId) return NextResponse.json({ ok: false, error: 'PROJECT_ID_REQUIRED' }, { status: 400 });
      if (!actor.isOwner && !actor.canManageShared && !actor.projectIds.includes(projectId)) {
        return NextResponse.json({ ok: false, error: 'PROJECT_MEMORY_WRITE_FORBIDDEN' }, { status: 403 });
      }
    }

    const memory = await createMemoryRecord({
      agentId: memoryOwnerId,
      kind: kind as MemoryKind,
      content,
      importance,
      scope,
      projectId,
      source: source as MemorySource,
      sourceId: typeof body.sourceId === 'string' ? body.sourceId.slice(0, 180) : null,
      tags,
      retentionUntil,
      provenance: {
        createdBy: auth.session!.userId,
        actorType: auth.session!.userType,
      },
    });

    return NextResponse.json({ ok: true, memory: { ...memory, tags, provenance: JSON.parse(memory.provenance) } }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes('FORBIDDEN') ? 403 : message.includes('NOT_FOUND') ? 404 : 500;
    console.error('POST /api/memories error:', message);
    return NextResponse.json({ ok: false, error: message || 'MEMORY_CREATE_FAILED' }, { status });
  }
}
