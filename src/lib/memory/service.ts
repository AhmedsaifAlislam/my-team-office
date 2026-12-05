import { createHash } from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import { auditLogV2, memoriesV2, tasksV2 } from '@/db/schema';
import { generateId } from '@/lib/utils';

export const MEMORY_SCOPES = ['agent_private', 'team_shared', 'project'] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

export const MEMORY_KINDS = [
  'fact',
  'preference',
  'decision',
  'lesson',
  'sop',
  'case',
  'correction',
  'context',
] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_SOURCES = ['manual', 'conversation', 'task', 'system', 'reflection', 'import'] as const;
export type MemorySource = (typeof MEMORY_SOURCES)[number];

export interface MemoryAccess {
  agentId: string;
  isOwner?: boolean;
  projectIds?: string[];
  requestedAgentId?: string | null;
}

export interface MemoryDraft {
  agentId: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  scope: MemoryScope;
  projectId?: string | null;
  source: MemorySource;
  sourceId?: string | null;
  tags: string[];
  provenance: Record<string, unknown>;
  retentionUntil?: string | null;
}

const STOP_WORDS = new Set([
  'من', 'في', 'على', 'الى', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك',
  'هو', 'هي', 'هم', 'انا', 'أنا', 'انت', 'أنت', 'ان', 'أن', 'او', 'أو',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
  'you', 'your', 'our', 'has', 'have', 'had', 'not', 'but', 'can', 'will',
]);

function tokens(value: string): Set<string> {
  const normalized = value
    .toLocaleLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return new Set(normalized.split(/\s+/).filter((token) => token.length > 2 && !STOP_WORDS.has(token)));
}

export async function getAgentProjectIds(agentId: string): Promise<string[]> {
  const rows = await db.select({ project: tasksV2.project })
    .from(tasksV2)
    .where(and(eq(tasksV2.assigneeId, agentId), sql`${tasksV2.status} NOT IN ('ARCHIVED', 'CANCELLED')`));
  return [...new Set(rows.map((row) => row.project).filter((project): project is string => Boolean(project)))];
}

export async function getMemoryById(id: string) {
  const [memory] = await db.select().from(memoriesV2).where(eq(memoriesV2.id, id)).limit(1);
  return memory ?? null;
}

export async function listReadableMemories(
  access: MemoryAccess,
  options: { scope?: MemoryScope; limit?: number } = {},
) {
  const filters: SQL[] = [
    eq(memoriesV2.status, 'active'),
    or(isNull(memoriesV2.retentionUntil), gt(memoriesV2.retentionUntil, new Date().toISOString()))!,
  ];

  if (!access.isOwner) {
    const visibleScopes: SQL[] = [
      and(eq(memoriesV2.scope, 'agent_private'), eq(memoriesV2.agentId, access.agentId))!,
      eq(memoriesV2.scope, 'team_shared'),
    ];
    if (access.projectIds?.length) {
      visibleScopes.push(and(
        eq(memoriesV2.scope, 'project'),
        inArray(memoriesV2.projectId, access.projectIds),
      )!);
    }
    filters.push(or(...visibleScopes)!);
  }

  if (options.scope) filters.push(eq(memoriesV2.scope, options.scope));
  if (access.requestedAgentId) {
    const requestedScopes: SQL[] = [
      eq(memoriesV2.scope, 'team_shared'),
      and(eq(memoriesV2.scope, 'agent_private'), eq(memoriesV2.agentId, access.requestedAgentId))!,
    ];
    if (access.projectIds?.length) {
      requestedScopes.push(and(
        eq(memoriesV2.scope, 'project'),
        inArray(memoriesV2.projectId, access.projectIds),
      )!);
    }
    filters.push(or(...requestedScopes)!);
  }

  return db.select().from(memoriesV2)
    .where(and(...filters))
    .orderBy(desc(memoriesV2.importance), desc(memoriesV2.createdAt))
    .limit(Math.min(300, Math.max(1, options.limit ?? 100)));
}

export async function createMemoryRecord(draft: MemoryDraft) {
  const now = new Date().toISOString();
  const memory = {
    id: generateId('mem'),
    agentId: draft.agentId,
    kind: draft.kind,
    content: draft.content,
    importance: draft.importance,
    embedding: null,
    orderId: null,
    createdAt: now,
    lastAccessedAt: null,
    scope: draft.scope,
    projectId: draft.projectId ?? null,
    source: draft.source,
    sourceId: draft.sourceId ?? null,
    tags: JSON.stringify(draft.tags),
    provenance: JSON.stringify({ ...draft.provenance, createdAt: now }),
    status: 'active',
    retentionUntil: draft.retentionUntil ?? null,
    updatedAt: now,
    archivedAt: null,
    accessCount: 0,
  };
  await db.transaction(async (tx) => {
    await tx.insert(memoriesV2).values(memory);
    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: String(draft.provenance.createdBy ?? draft.agentId),
      action: 'memory_created',
      target: memory.id,
      details: JSON.stringify({ scope: draft.scope, kind: draft.kind, source: draft.source }),
      createdAt: now,
    });
  });
  return memory;
}

export async function updateMemoryRecord(
  id: string,
  patch: Partial<Pick<MemoryDraft, 'kind' | 'content' | 'importance' | 'tags' | 'retentionUntil'>> & { status?: 'active' | 'archived' },
  actorId: string,
) {
  const now = new Date().toISOString();
  const update: Partial<typeof memoriesV2.$inferInsert> = { updatedAt: now };
  if (patch.kind !== undefined) update.kind = patch.kind;
  if (patch.content !== undefined) update.content = patch.content;
  if (patch.importance !== undefined) update.importance = patch.importance;
  if (patch.tags !== undefined) update.tags = JSON.stringify(patch.tags);
  if (patch.retentionUntil !== undefined) update.retentionUntil = patch.retentionUntil;
  if (patch.status !== undefined) {
    update.status = patch.status;
    update.archivedAt = patch.status === 'archived' ? now : null;
  }

  const [updated] = await db.transaction(async (tx) => {
    const rows = await tx.update(memoriesV2).set(update).where(eq(memoriesV2.id, id)).returning();
    if (rows[0]) {
      await tx.update(memoriesV2).set({
        provenance: JSON.stringify({
          ...safeJsonObject(rows[0].provenance),
          lastUpdatedBy: actorId,
          lastUpdatedAt: now,
        }),
      }).where(eq(memoriesV2.id, id));
      await tx.insert(auditLogV2).values({
        id: generateId('audit'),
        actor: actorId,
        action: patch.status === 'archived' ? 'memory_archived' : 'memory_updated',
        target: id,
        details: JSON.stringify({ fields: Object.keys(patch) }),
        createdAt: now,
      });
    }
    return rows;
  });
  return updated ?? null;
}

function safeJsonObject(value: string | null | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export interface RetrievedMemory {
  id: string;
  kind: string;
  scope: string;
  content: string;
  importance: number;
  source: string;
  createdAt: string;
  tags: string[];
  accessCount: number;
  score: number;
  relevance: number;
}

export async function retrieveAgentMemories(
  access: MemoryAccess,
  query: string,
  options: { limit?: number; maxChars?: number; scope?: MemoryScope } = {},
): Promise<{ memories: RetrievedMemory[]; context: string }> {
  const candidates = await listReadableMemories(access, { limit: 250, scope: options.scope });
  const queryTokens = tokens(query);
  const now = Date.now();

  const scored = candidates.map((memory) => {
    const contentTokens = tokens(`${memory.kind} ${memory.content} ${memory.tags}`);
    const matches = [...queryTokens].filter((token) => contentTokens.has(token)).length;
    const relevance = queryTokens.size ? matches / queryTokens.size : 0;
    const ageDays = Math.max(0, (now - new Date(memory.createdAt).getTime()) / 86_400_000);
    const recency = Math.exp(-ageDays / 60);
    const importance = Math.min(10, Math.max(1, memory.importance)) / 10;
    const score = queryTokens.size
      ? relevance * 0.55 + importance * 0.25 + recency * 0.20
      : importance * 0.55 + recency * 0.45;
    const tags = parseTags(memory.tags);
    return {
      id: memory.id,
      kind: memory.kind,
      scope: memory.scope,
      content: memory.content,
      importance: memory.importance,
      source: memory.source,
      createdAt: memory.createdAt,
      tags,
      accessCount: memory.accessCount,
      score,
      relevance,
    };
  }).filter((memory) => queryTokens.size === 0 || memory.relevance > 0 || memory.importance >= 9)
    .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt));

  const maxChars = Math.max(1000, Math.min(8000, options.maxChars ?? 4800));
  const selected: RetrievedMemory[] = [];
  let usedChars = 0;
  for (const memory of scored) {
    if (selected.length >= (options.limit ?? 8)) break;
    const nextChars = memory.content.length + 180;
    if (usedChars + nextChars > maxChars) continue;
    selected.push(memory);
    usedChars += nextChars;
  }

  const context = selected.map((memory, index) =>
    `[${index + 1}] scope=${memory.scope}; kind=${memory.kind}; importance=${memory.importance}/10; source=${memory.source}\n${memory.content}`
  ).join('\n\n');

  const timestamp = new Date().toISOString();
  const queryHash = createHash('sha256').update(query).digest('hex');
  await db.transaction(async (tx) => {
    for (const memory of selected) {
      await tx.update(memoriesV2).set({
        lastAccessedAt: timestamp,
        accessCount: sql`${memoriesV2.accessCount} + 1`,
      }).where(eq(memoriesV2.id, memory.id));
    }
    await tx.insert(auditLogV2).values({
      id: generateId('audit'),
      actor: access.agentId,
      action: 'memory_retrieval',
      target: access.agentId,
      details: JSON.stringify({
        queryHash,
        memoryIds: selected.map((memory) => memory.id),
        scores: selected.map((memory) => ({ id: memory.id, score: Number(memory.score.toFixed(4)) })),
      }),
      createdAt: timestamp,
    });
  });

  return { memories: selected, context };
}

export function parseTags(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === 'string') : [];
  } catch {
    return [];
  }
}
