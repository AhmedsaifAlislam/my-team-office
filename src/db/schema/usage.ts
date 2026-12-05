import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

export const usageV2 = sqliteTable('usage_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id'),
  model: text('model').notNull(),
  promptTokens: integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  costUsd: real('cost_usd').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  createdAtIdx: index('idx_usage_created_at').on(table.createdAt),
  agentIdx: index('idx_usage_agent').on(table.agentId, table.createdAt),
}));

export type UsageV2 = typeof usageV2.$inferSelect;
export type NewUsageV2 = typeof usageV2.$inferInsert;