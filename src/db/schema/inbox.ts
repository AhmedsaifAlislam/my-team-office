import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const inboxItemsV2 = sqliteTable('inbox_items_v2', {
  id: text('id').primaryKey(),
  source: text('source').notNull(),
  rawText: text('raw_text'),
  attachments: text('attachments').notNull().default('[]'),
  structured: text('structured').notNull().default('[]'),
  bestSerialImage: text('best_serial_image'),
  status: text('status').notNull().default('new'),
  error: text('error'),
  createdAt: text('created_at').notNull(),
  processedAt: text('processed_at'),
}, (table) => ({
  statusIdx: index('idx_inbox_status').on(table.status),
  createdAtIdx: index('idx_inbox_created_at').on(table.createdAt),
}));

export type InboxItemV2 = typeof inboxItemsV2.$inferSelect;
export type NewInboxItemV2 = typeof inboxItemsV2.$inferInsert;