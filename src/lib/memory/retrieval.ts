import { and, desc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import { db } from '@/db';
import { memoriesV2 } from '@/db/schema';
import { recordInternalMetric } from '@/lib/observability/withApiMetrics';

export interface RetrievedAgentMemory {
  id: string;
  kind: string;
  content: string;
  importance: number;
  source: string;
  sourceRef: string | null;
  tags: string[];
  score: number;
}

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLocaleLowerCase()
      .normalize('NFKC')
      .split(/[^\p{L}\p{N}_]+/u)
      .map((token) => token.trim())
      .filter((token) => token.length > 1),
  );
}

/**
 * Bounded local keyword retrieval. No external embedding provider or vector
 * database is required; private agent scope is enforced in the query itself.
 */
async function retrieveAgentMemoriesImpl(
  agentId: string,
  query: string,
  limit = 5,
): Promise<RetrievedAgentMemory[]> {
  const now = new Date();
  const candidates = await db
    .select()
    .from(memoriesV2)
    .where(and(
      eq(memoriesV2.agentId, agentId),
      eq(memoriesV2.visibility, 'private'),
      isNull(memoriesV2.deletedAt),
      or(isNull(memoriesV2.expiresAt), gt(memoriesV2.expiresAt, now.toISOString())),
    ))
    .orderBy(desc(memoriesV2.importance), desc(memoriesV2.updatedAt))
    .limit(80);

  if (candidates.length === 0) return [];
  const queryTokens = tokenize(query);
  if (queryTokens.size === 0) return [];

  const scored = candidates.map((memory) => {
    const memoryTokens = tokenize([memory.kind, memory.content, memory.tags].join(' '));
    let overlap = 0;
    for (const token of queryTokens) if (memoryTokens.has(token)) overlap += 1;
    const relevance = overlap / Math.max(1, queryTokens.size);
    const ageDays = Math.max(0, (now.getTime() - new Date(memory.updatedAt || memory.createdAt).getTime()) / 86400000);
    const recency = 1 / (1 + ageDays / 21);
    const importance = Math.max(1, Math.min(10, memory.importance)) / 10;
    const score = relevance * 0.65 + importance * 0.25 + recency * 0.10;
    let tags: string[] = [];
    try {
      const parsed = JSON.parse(memory.tags || '[]');
      if (Array.isArray(parsed)) tags = parsed.filter((tag): tag is string => typeof tag === 'string');
    } catch {
      tags = [];
    }
    return {
      id: memory.id,
      kind: memory.kind,
      content: memory.content,
      importance: memory.importance,
      source: memory.source,
      sourceRef: memory.sourceRef,
      tags,
      score,
      relevance,
    };
  }).filter((memory) => memory.relevance > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(8, limit)));

  if (scored.length > 0) {
    const ids = scored.map((memory) => memory.id);
    await db.update(memoriesV2)
      .set({ lastAccessedAt: now.toISOString() })
      .where(inArray(memoriesV2.id, ids));
  }

  return scored.map(({ relevance: _relevance, ...memory }) => memory);
}

export async function retrieveAgentMemories(
  agentId: string,
  query: string,
  limit = 5,
): Promise<RetrievedAgentMemory[]> {
  const startedAt = performance.now();
  let statusCode = 200;
  try {
    return await retrieveAgentMemoriesImpl(agentId, query, limit);
  } catch (error) {
    statusCode = 500;
    throw error;
  } finally {
    await recordInternalMetric('memory_retrieval', performance.now() - startedAt, statusCode);
  }
}

export function formatMemoryContext(memories: RetrievedAgentMemory[], maxChars = 2600): string {
  if (memories.length === 0) return '';
  const lines = memories.map((memory, index) => {
    const tags = memory.tags.length ? ` | tags: ${memory.tags.join(', ')}` : '';
    const source = memory.sourceRef ? ` | ref: ${memory.sourceRef}` : '';
    return `${index + 1}. [${memory.kind}; importance ${memory.importance}/10; source ${memory.source}${source}${tags}] ${memory.content.slice(0, 900)}`;
  });
  let output = lines.join('\n');
  if (output.length > maxChars) output = output.slice(0, maxChars);
  return output;
}
