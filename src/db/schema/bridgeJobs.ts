import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const bridgeJobsV2 = sqliteTable('bridge_jobs_v2', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  status: text('status').notNull().default('pending'),
  payload: text('payload').notNull().default('{}'),
  result: text('result'),
  error: text('error'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  typeStatusIdx: index('idx_bridge_jobs_type_status').on(table.type, table.status, table.createdAt),
  statusIdx: index('idx_bridge_jobs_status').on(table.status),
}));

export type BridgeJobV2 = typeof bridgeJobsV2.$inferSelect;
export type NewBridgeJobV2 = typeof bridgeJobsV2.$inferInsert;