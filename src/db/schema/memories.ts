import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const memoriesV2 = sqliteTable('memories_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),
  kind: text('kind').notNull(),
  content: text('content').notNull(),
  importance: integer('importance').notNull().default(5),
  embedding: text('embedding'),
  orderId: text('order_id'),
  source: text('source').notNull().default('manual'),
  sourceRef: text('source_ref'),
  visibility: text('visibility').notNull().default('private'),
  tags: text('tags').notNull().default('[]'),
  contentHash: text('content_hash'),
  expiresAt: text('expires_at'),
  deletedAt: text('deleted_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull().default(''),
  lastAccessedAt: text('last_accessed_at'),
}, (table) => ({
  agentIdx: index('idx_memories_agent').on(table.agentId, table.createdAt),
  orderIdx: index('idx_memories_order').on(table.orderId),
  activeScopeIdx: index('idx_memories_active_scope').on(table.agentId, table.visibility, table.deletedAt, table.expiresAt),
}));

export const memoryRevisionsV2 = sqliteTable('memory_revisions_v2', {
  id: text('id').primaryKey(),
  memoryId: text('memory_id').notNull().references(() => memoriesV2.id, { onDelete: 'cascade' }),
  agentId: text('agent_id').notNull(),
  revisedBy: text('revised_by'),
  previousContent: text('previous_content').notNull(),
  newContent: text('new_content').notNull(),
  reason: text('reason'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  memoryIdx: index('idx_memory_revisions_memory').on(table.memoryId, table.createdAt),
}));

export type MemoryV2 = typeof memoriesV2.$inferSelect;
export type NewMemoryV2 = typeof memoriesV2.$inferInsert;
export type MemoryRevisionV2 = typeof memoryRevisionsV2.$inferSelect;