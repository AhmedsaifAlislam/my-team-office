import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const memoriesV2 = sqliteTable('memories_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),
  scope: text('scope').notNull().default('agent_private'),
  projectId: text('project_id'),
  source: text('source').notNull().default('legacy_import'),
  sourceRef: text('source_ref'),
  tags: text('tags').notNull().default('[]'),
  metadata: text('metadata').notNull().default('{}'),
  status: text('status').notNull().default('active'),
  supersedesId: text('supersedes_id'),
  expiresAt: text('expires_at'),
  deletedAt: text('deleted_at'),
  updatedAt: text('updated_at'),
  kind: text('kind').notNull(),
  content: text('content').notNull(),
  importance: integer('importance').notNull().default(5),
  embedding: text('embedding'),
  orderId: text('order_id'),
  createdAt: text('created_at').notNull(),
  lastAccessedAt: text('last_accessed_at'),
}, (table) => ({
  agentIdx: index('idx_memories_agent').on(table.agentId, table.createdAt),
  orderIdx: index('idx_memories_order').on(table.orderId),
  scopeIdx: index('idx_memories_scope').on(table.scope, table.status, table.createdAt),
  projectIdx: index('idx_memories_project').on(table.projectId),
}));

export type MemoryV2 = typeof memoriesV2.$inferSelect;
export type NewMemoryV2 = typeof memoriesV2.$inferInsert;