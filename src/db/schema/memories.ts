import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const memoriesV2 = sqliteTable('memories_v2', {
  id: text('id').primaryKey(),
  // Creator/owner agent. For team-shared records this is the author, not the reader scope.
  agentId: text('agent_id').notNull(),
  kind: text('kind').notNull(),
  content: text('content').notNull(),
  importance: integer('importance').notNull().default(5),
  embedding: text('embedding'),
  orderId: text('order_id'),
  createdAt: text('created_at').notNull(),
  lastAccessedAt: text('last_accessed_at'),
  scope: text('scope').notNull().default('agent_private'),
  projectId: text('project_id'),
  source: text('source').notNull().default('manual'),
  sourceId: text('source_id'),
  tags: text('tags').notNull().default('[]'),
  provenance: text('provenance').notNull().default('{}'),
  status: text('status').notNull().default('active'),
  retentionUntil: text('retention_until'),
  updatedAt: text('updated_at').notNull(),
  archivedAt: text('archived_at'),
  accessCount: integer('access_count').notNull().default(0),
}, (table) => ({
  agentIdx: index('idx_memories_agent').on(table.agentId, table.createdAt),
  orderIdx: index('idx_memories_order').on(table.orderId),
  scopeStatusIdx: index('idx_memories_scope_status').on(table.scope, table.status, table.createdAt),
  projectIdx: index('idx_memories_project').on(table.projectId, table.status),
}));

export type MemoryV2 = typeof memoriesV2.$inferSelect;
export type NewMemoryV2 = typeof memoriesV2.$inferInsert;
