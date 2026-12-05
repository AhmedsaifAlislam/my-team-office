import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const windowsV2 = sqliteTable('windows_v2', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  type: text('type').notNull(),
  title: text('title'),
  bounds: text('bounds'),
  state: text('state').notNull().default('open'),
  metadata: text('metadata'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  userIdx: index('idx_windows_user').on(table.userId),
  typeIdx: index('idx_windows_type').on(table.type),
}));

export type WindowV2 = typeof windowsV2.$inferSelect;
export type NewWindowV2 = typeof windowsV2.$inferInsert;