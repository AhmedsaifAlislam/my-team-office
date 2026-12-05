import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const memoriesV2 = sqliteTable('memories_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),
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
}));

export type MemoryV2 = typeof memoriesV2.$inferSelect;
export type NewMemoryV2 = typeof memoriesV2.$inferInsert;