/**
 * === السؤال الأول: دالة الاسترجاع ثلاثية المعايير ===
 * Context Retrieval with Recency, Importance, Relevance scoring
 * Token budget: 8K max, with audit metadata
 */

import { createClient } from '@supabase/supabase-js';
import { OpenAIEmbeddings } from '@langchain/openai';
import { cosineSimilarity } from './utils/math';

// ============================================
// DATABASE SCHEMA (PostgreSQL + pgvector)
// ============================================

/*
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Context chunks table
CREATE TABLE context_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_id UUID NOT NULL,
    session_id UUID NOT NULL,
    content TEXT NOT NULL,
    token_count INT NOT NULL,
    
    -- Scoring dimensions (pre-computed or computed at write)
    importance_score SMALLINT NOT NULL CHECK (importance_score BETWEEN 1 AND 10),
    -- 1=trivial, 5=standard, 8=critical decision, 10=architectural
    
    -- Timestamps for recency
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_accessed_at TIMESTAMPTZ,
    access_count INT DEFAULT 0,
    
    -- Vector embedding (1536 dims for text-embedding-3-small)
    embedding VECTOR(1536),
    
    -- Metadata for audit trail
    metadata JSONB NOT NULL DEFAULT '{}',
    -- {
    --   "source": "decision|code|log|correspondence",
    --   "tags": ["auth", "payment"],
    --   "parent_chunk_id": "uuid",
    --   "decision_type": "architectural|tactical|operational"
    -- }
    
    -- Full-text search
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('english', content)
    ) STORED
);

-- Indexes
CREATE INDEX idx_context_chunks_embedding ON context_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_context_chunks_agent_session ON context_chunks (agent_id, session_id);
CREATE INDEX idx_context_chunks_created_at ON context_chunks (created_at DESC);
CREATE INDEX idx_context_chunks_importance ON context_chunks (importance_score DESC);
CREATE INDEX idx_context_chunks_search ON context_chunks USING GIN (search_vector);

-- Audit log for retrieval decisions (append-only)
CREATE TABLE retrieval_audit_log (
    id BIGSERIAL PRIMARY KEY,
    query_hash CHAR(64) NOT NULL,  -- SHA256 of query
    retrieved_chunk_ids UUID[] NOT NULL,
    scoring_breakdown JSONB NOT NULL,  -- Per-chunk score components
    total_tokens INT NOT NULL,
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    requester_agent_id UUID NOT NULL
);
*/

// ============================================
// TYPES & INTERFACES
// ============================================

interface ContextChunk {
  id: string;
  agentId: string;
  sessionId: string;
  content: string;
  tokenCount: number;
  importanceScore: number; // 1-10
  createdAt: Date;
  lastAccessedAt: Date | null;
  accessCount: number;
  embedding: number[]; // 1536 dims
  metadata: ChunkMetadata;
}

interface ChunkMetadata {
  source: 'decision' | 'code' | 'log' | 'correspondence' | 'observation';
  tags: string[];
  parentChunkId?: string;
  decisionType?: 'architectural' | 'tactical' | 'operational';
  [key: string]: unknown;
}

interface RetrievalQuery {
  queryText: string;
  queryEmbedding: number[];
  requestingAgentId: string;
  sessionId?: string;
  maxTokens: number; // default 8000
  timeWindowHours?: number; // optional recency filter
  minImportance?: number; // optional importance floor
  tagFilter?: string[]; // optional tag filter
}

interface ScoredChunk extends ContextChunk {
  scores: {
    recency: number;      // 0-1, normalized
    importance: number;   // 0-1, normalized (importanceScore / 10)
    relevance: number;    // 0-1, cosine similarity
    combined: number;     // weighted sum
  };
  auditReason: string;    // Human-readable explanation
}

interface RetrievalResult {
  chunks: ScoredChunk[];
  totalTokens: number;
  auditMetadata: RetrievalAuditEntry;
}

interface RetrievalAuditEntry {
  queryHash: string;
  retrievedChunkIds: string[];
  scoringBreakdown: ScoringBreakdown[];
  totalTokens: number;
  timestamp: Date;
  requesterAgentId: string;
  config: RetrievalConfig;
}

interface ScoringBreakdown {
  chunkId: string;
  recencyScore: number;
  importanceScore: number;
  relevanceScore: number;
  combinedScore: number;
  tokenCount: number;
  selectionRank: number;
}

interface RetrievalConfig {
  weights: {
    recency: number;
    importance: number;
    relevance: number;
  };
  maxTokens: number;
  timeWindowHours?: number;
  minImportance?: number;
  tagFilter?: string[];
}

// ============================================
// CONFIGURATION
// ============================================

const DEFAULT_CONFIG: RetrievalConfig = {
  weights: {
    recency: 0.30,
    importance: 0.25,
    relevance: 0.45,
  },
  maxTokens: 8000,
};

// Token estimation (rough: 1 token ≈ 4 chars for English, 2-3 for Arabic)
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

// ============================================
// CORE RETRIEVAL ENGINE
// ============================================

export class ContextRetriever {
  private supabase: ReturnType<typeof createClient>;
  private embeddings: OpenAIEmbeddings;
  private config: RetrievalConfig;

  constructor(
    supabaseUrl: string,
    supabaseKey: string,
    openaiApiKey: string,
    config: Partial<RetrievalConfig> = {}
  ) {
    this.supabase = createClient(supabaseUrl, supabaseKey);
    this.embeddings = new OpenAIEmbeddings({
      openAIApiKey: openaiApiKey,
      modelName: 'text-embedding-3-small', // 1536 dims
    });
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Main retrieval function - 三大基準でスコアリングしてトップKを返す
   */
  async retrieve(query: RetrievalQuery): Promise<RetrievalResult> {
    const queryEmbedding = query.queryEmbedding ?? await this.embeddings.embedQuery(query.queryText);
    
    // 1. Candidate fetch (broad filter first)
    const candidates = await this.fetchCandidates(query, queryEmbedding);
    
    if (candidates.length === 0) {
      return this.emptyResult(query.queryText, query.requestingAgentId);
    }

    // 2. Score all candidates on three dimensions
    const scored = this.scoreCandidates(candidates, queryEmbedding, query);
    
    // 3. Select within token budget (greedy by combined score)
    const selected = this.selectWithinBudget(scored, this.config.maxTokens);
    
    // 4. Build audit trail
    const auditEntry = this.buildAuditEntry(query, selected, query.requestingAgentId);
    
    // 5. Persist audit log (async, fire-and-forget)
    this.logAudit(auditEntry).catch(console.error);
    
    // 6. Update access stats (async)
    this.updateAccessStats(selected.map(s => s.id)).catch(console.error);

    return {
      chunks: selected,
      totalTokens: selected.reduce((sum, c) => sum + c.tokenCount, 0),
      auditMetadata: auditEntry,
    };
  }

  /**
   * Fetch candidate chunks with broad filters
   * Uses vector similarity + optional filters
   */
  private async fetchCandidates(
    query: RetrievalQuery,
    queryEmbedding: number[]
  ): Promise<ContextChunk[]> {
    let sql = `
      SELECT 
        id, agent_id, session_id, content, token_count,
        importance_score, created_at, last_accessed_at, access_count,
        embedding, metadata
      FROM context_chunks
      WHERE 1=1
    `;
    const params: unknown[] = [];

    // Optional session filter
    if (query.sessionId) {
      params.push(query.sessionId);
      sql += ` AND session_id = $${params.length}`;
    }

    // Optional time window
    if (query.timeWindowHours ?? this.config.timeWindowHours) {
      const hours = query.timeWindowHours ?? this.config.timeWindowHours!;
      params.push(new Date(Date.now() - hours * 3600 * 1000).toISOString());
      sql += ` AND created_at >= $${params.length}`;
    }

    // Optional importance floor
    if (query.minImportance ?? this.config.minImportance) {
      const minImp = query.minImportance ?? this.config.minImportance!;
      params.push(minImp);
      sql += ` AND importance_score >= $${params.length}`;
    }

    // Optional tag filter (JSONB containment)
    if (query.tagFilter?.length ?? this.config.tagFilter?.length) {
      const tags = query.tagFilter ?? this.config.tagFilter!;
      params.push(tags);
      sql += ` AND metadata->'tags' ?| $${params.length}`;
    }

    // Vector similarity pre-filter (top 200 by cosine)
    // Using pgvector's <=> operator for cosine distance
    params.push(JSON.stringify(queryEmbedding));
    sql += `
      ORDER BY embedding <=> $${params.length}::vector
      LIMIT 200
    `;

    const { data, error } = await this.supabase.rpc('execute_sql', { sql, params });
    if (error) throw new Error(`Candidate fetch failed: ${error.message}`);
    
    return (data ?? []).map(this.mapRowToChunk);
  }

  /**
   * Score each candidate on three dimensions
   */
  private scoreCandidates(
    candidates: ContextChunk[],
    queryEmbedding: number[],
    query: RetrievalQuery
  ): ScoredChunk[] {
    const now = Date.now();
    const maxAgeMs = (query.timeWindowHours ?? this.config.timeWindowHours ?? 168) * 3600 * 1000; // default 1 week
    
    // Find min/max for normalization
    const ages = candidates.map(c => now - c.createdAt.getTime());
    const minAge = Math.min(...ages);
    const maxAge = Math.max(...ages);
    const ageRange = maxAge - minAge || 1;

    return candidates.map(chunk => {
      // --- RECENCY: newer = higher (0-1) ---
      const ageMs = now - chunk.createdAt.getTime();
      const recency = 1 - Math.min(ageMs / maxAgeMs, 1);
      // Alternative: normalize within candidate set
      // const recency = 1 - (ageMs - minAge) / ageRange;

      // --- IMPORTANCE: 1-10 normalized to 0-1 ---
      const importance = chunk.importanceScore / 10;

      // --- RELEVANCE: cosine similarity (0-1) ---
      const relevance = cosineSimilarity(chunk.embedding, queryEmbedding);

      // --- COMBINED: weighted sum ---
      const { recency: wR, importance: wI, relevance: wV } = this.config.weights;
      const combined = wR * recency + wI * importance + wV * relevance;

      // --- AUDIT REASON: human-readable ---
      const auditReason = this.buildAuditReason(chunk, recency, importance, relevance, combined);

      return {
        ...chunk,
        scores: { recency, importance, relevance, combined },
        auditReason,
      };
    }).sort((a, b) => b.scores.combined - a.scores.combined);
  }

  /**
   * Build human-readable audit reason for each chunk
   */
  private buildAuditReason(
    chunk: ContextChunk,
    recency: number,
    importance: number,
    relevance: number,
    combined: number
  ): string {
    const reasons: string[] = [];
    
    if (relevance > 0.8) reasons.push(`High semantic match (${(relevance * 100).toFixed(0)}%)`);
    else if (relevance > 0.6) reasons.push(`Good semantic match (${(relevance * 100).toFixed(0)}%)`);
    else reasons.push(`Moderate semantic match (${(relevance * 100).toFixed(0)}%)`);

    if (importance > 0.8) reasons.push(`Critical importance (${chunk.importanceScore}/10)`);
    else if (importance > 0.5) reasons.push(`Standard importance (${chunk.importanceScore}/10)`);
    else reasons.push(`Low importance (${chunk.importanceScore}/10)`);

    const ageHours = (Date.now() - chunk.createdAt.getTime()) / 3600000;
    if (ageHours < 1) reasons.push(`Very recent (${Math.round(ageHours * 60)} min ago)`);
    else if (ageHours < 24) reasons.push(`Recent (${Math.round(ageHours)} hrs ago)`);
    else reasons.push(`${Math.round(ageHours / 24)} days old`);

    if (chunk.metadata.decisionType === 'architectural') {
      reasons.push('Architectural decision');
    } else if (chunk.metadata.decisionType === 'tactical') {
      reasons.push('Tactical decision');
    }

    return reasons.join(' | ');
  }

  /**
   * Greedy selection within token budget
   * Takes highest-scoring chunks until budget exhausted
   */
  private selectWithinBudget(scored: ScoredChunk[], maxTokens: number): ScoredChunk[] {
    let tokenSum = 0;
    const selected: ScoredChunk[] = [];

    for (let i = 0; i < scored.length; i++) {
      const chunk = scored[i];
      if (tokenSum + chunk.tokenCount > maxTokens) {
        // Try to find a smaller chunk that fits
        const remaining = maxTokens - tokenSum;
        const fitIndex = scored.slice(i + 1).findIndex(c => c.tokenCount <= remaining);
        if (fitIndex !== -1) {
          const fitChunk = scored[i + 1 + fitIndex];
          selected.push({ ...fitChunk, scores: { ...fitChunk.scores }, auditReason: fitChunk.auditReason });
          tokenSum += fitChunk.tokenCount;
        }
        break;
      }
      selected.push({ ...chunk, scores: { ...chunk.scores }, auditReason: chunk.auditReason });
      tokenSum += chunk.tokenCount;
    }

    // Add selection rank to each
    return selected.map((c, i) => ({ ...c, scores: { ...c.scores } })) as ScoredChunk[];
  }

  /**
   * Build audit entry for logging
   */
  private buildAuditEntry(
    query: RetrievalQuery,
    selected: ScoredChunk[],
    requesterAgentId: string
  ): RetrievalAuditEntry {
    const queryHash = this.hashQuery(query.queryText);
    
    return {
      queryHash,
      retrievedChunkIds: selected.map(c => c.id),
      scoringBreakdown: selected.map((c, i) => ({
        chunkId: c.id,
        recencyScore: c.scores.recency,
        importanceScore: c.scores.importance,
        relevanceScore: c.scores.relevance,
        combinedScore: c.scores.combined,
        tokenCount: c.tokenCount,
        selectionRank: i + 1,
      })),
      totalTokens: selected.reduce((sum, c) => sum + c.tokenCount, 0),
      timestamp: new Date(),
      requesterAgentId,
      config: this.config,
    };
  }

  /**
   * Persist audit log (append-only)
   */
  private async logAudit(entry: RetrievalAuditEntry): Promise<void> {
    const { error } = await this.supabase
      .from('retrieval_audit_log')
      .insert({
        query_hash: entry.queryHash,
        retrieved_chunk_ids: entry.retrievedChunkIds,
        scoring_breakdown: entry.scoringBreakdown,
        total_tokens: entry.totalTokens,
        requester_agent_id: entry.requesterAgentId,
      });
    if (error) console.error('Audit log failed:', error);
  }

  /**
   * Update access statistics for retrieved chunks
   */
  private async updateAccessStats(chunkIds: string[]): Promise<void> {
    if (chunkIds.length === 0) return;
    const { error } = await this.supabase.rpc('increment_access_count', { chunk_ids: chunkIds });
    if (error) console.error('Access stats update failed:', error);
  }

  private hashQuery(text: string): string {
    // Simple hash for demo; use crypto.subtle in production
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash) + text.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(16, '0');
  }

  private mapRowToChunk(row: Record<string, unknown>): ContextChunk {
    return {
      id: row.id as string,
      agentId: row.agent_id as string,
      sessionId: row.session_id as string,
      content: row.content as string,
      tokenCount: row.token_count as number,
      importanceScore: row.importance_score as number,
      createdAt: new Date(row.created_at as string),
      lastAccessedAt: row.last_accessed_at ? new Date(row.last_accessed_at as string) : null,
      accessCount: row.access_count as number,
      embedding: row.embedding as number[],
      metadata: row.metadata as ChunkMetadata,
    };
  }

  private emptyResult(queryText: string, requesterAgentId: string): RetrievalResult {
    return {
      chunks: [],
      totalTokens: 0,
      auditMetadata: {
        queryHash: this.hashQuery(queryText),
        retrievedChunkIds: [],
        scoringBreakdown: [],
        totalTokens: 0,
        timestamp: new Date(),
        requesterAgentId,
        config: this.config,
      },
    };
  }
}

// ============================================
// UTILITY: Cosine Similarity
// ============================================

// In utils/math.ts
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error('Vector dimension mismatch');
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ============================================
// POSTGRESQL RPC FUNCTIONS (run once)
// ============================================

/*
-- Execute arbitrary SQL (for complex queries)
CREATE OR REPLACE FUNCTION execute_sql(sql TEXT, params JSONB)
RETURNS SETOF RECORD AS $$
BEGIN
  RETURN QUERY EXECUTE sql USING params;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Increment access count atomically
CREATE OR REPLACE FUNCTION increment_access_count(chunk_ids UUID[])
RETURNS VOID AS $$
BEGIN
  UPDATE context_chunks
  SET access_count = access_count + 1,
      last_accessed_at = NOW()
  WHERE id = ANY(chunk_ids);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
*/

// ============================================
// USAGE EXAMPLE
// ============================================

/*
const retriever = new ContextRetriever(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
  process.env.OPENAI_API_KEY!,
  {
    weights: { recency: 0.3, importance: 0.25, relevance: 0.45 },
    maxTokens: 8000,
    timeWindowHours: 168, // 1 week
  }
);

const result = await retriever.retrieve({
  queryText: "How did we handle Stripe webhook idempotency?",
  requestingAgentId: "agent-dev-001",
  sessionId: "session-abc-123",
  maxTokens: 8000,
  tagFilter: ["payment", "webhook"],
});

console.log(`Retrieved ${result.chunks.length} chunks (${result.totalTokens} tokens)`);
result.chunks.forEach((c, i) => {
  console.log(`${i+1}. [${c.scores.combined.toFixed(3)}] ${c.auditReason}`);
  console.log(`   ${c.content.slice(0, 120)}...`);
});
console.log('Audit:', JSON.stringify(result.auditMetadata, null, 2));
*/