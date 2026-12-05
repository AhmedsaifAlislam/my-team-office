import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, Permission } from '@/lib/auth/permissions';
import { getMemoryById, parseTags, updateMemoryRecord, MEMORY_KINDS } from '@/lib/memory/service';
import { canWriteMemory, resolveMemoryActorContext } from '@/lib/memory/access';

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

async function authorizeMemoryMutation(req: NextRequest, id: string) {
  const auth = requirePermission(req as any, Permission.CAN_READ_STATE);
  if (!auth.authorized) return { response: auth.response! } as const;

  const memory = await getMemoryById(id);
  if (!memory) return { response: NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 }) } as const;

  let actor: Awaited<ReturnType<typeof resolveMemoryActorContext>>;
  try { actor = await resolveMemoryActorContext(auth.session!); }
  catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { response: NextResponse.json({ ok: false, error: message }, { status: message.includes('FORBIDDEN') ? 403 : 500 }) } as const;
  }
  if (!canWriteMemory(memory, actor)) {
    return { response: NextResponse.json({ ok: false, error: 'MEMORY_WRITE_FORBIDDEN' }, { status: 403 }) } as const;
  }
  return { auth, memory, actor } as const;
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authorized = await authorizeMemoryMutation(req, id);
    if ('response' in authorized) return authorized.response;

    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const patch: {
      kind?: (typeof MEMORY_KINDS)[number];
      content?: string;
      importance?: number;
      tags?: string[];
      retentionUntil?: string | null;
      status?: 'active' | 'archived';
    } = {};

    if (body.kind !== undefined) {
      if (typeof body.kind !== 'string' || !MEMORY_KINDS.includes(body.kind as (typeof MEMORY_KINDS)[number])) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_KIND' }, { status: 400 });
      }
      patch.kind = body.kind as (typeof MEMORY_KINDS)[number];
    }
    if (body.content !== undefined) {
      if (typeof body.content !== 'string' || !body.content.trim() || body.content.length > 5000 || containsCredentialLikeText(body.content)) {
        return NextResponse.json({ ok: false, error: 'INVALID_OR_SENSITIVE_MEMORY_CONTENT' }, { status: 400 });
      }
      patch.content = body.content.trim();
    }
    if (body.importance !== undefined) {
      const importance = Number(body.importance);
      if (!Number.isInteger(importance) || importance < 1 || importance > 10) {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_IMPORTANCE' }, { status: 400 });
      }
      patch.importance = importance;
    }
    if (body.tags !== undefined) {
      const tags = parseTagsInput(body.tags);
      if (!tags) return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_TAGS' }, { status: 400 });
      patch.tags = tags;
    }
    if (body.retentionUntil !== undefined) {
      const retentionUntil = normalizeRetention(body.retentionUntil);
      if (retentionUntil === undefined) return NextResponse.json({ ok: false, error: 'INVALID_RETENTION_DATE' }, { status: 400 });
      patch.retentionUntil = retentionUntil;
    }
    if (body.status !== undefined) {
      if (body.status !== 'active' && body.status !== 'archived') {
        return NextResponse.json({ ok: false, error: 'INVALID_MEMORY_STATUS' }, { status: 400 });
      }
      patch.status = body.status;
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ ok: false, error: 'NO_MEMORY_FIELDS_TO_UPDATE' }, { status: 400 });
    }

    const updated = await updateMemoryRecord(id, patch, authorized.auth.session!.userId);
    if (!updated) return NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 });
    return NextResponse.json({
      ok: true,
      memory: { ...updated, tags: parseTags(updated.tags) },
    });
  } catch (error) {
    console.error('PATCH /api/memories/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'MEMORY_UPDATE_FAILED' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const authorized = await authorizeMemoryMutation(req, id);
    if ('response' in authorized) return authorized.response;

    const archived = await updateMemoryRecord(
      id,
      { status: 'archived' },
      authorized.auth.session!.userId,
    );
    if (!archived) return NextResponse.json({ ok: false, error: 'MEMORY_NOT_FOUND' }, { status: 404 });
    return NextResponse.json({ ok: true, memory: archived, archived: true });
  } catch (error) {
    console.error('DELETE /api/memories/[id] error:', error);
    return NextResponse.json({ ok: false, error: 'MEMORY_ARCHIVE_FAILED' }, { status: 500 });
  }
}
