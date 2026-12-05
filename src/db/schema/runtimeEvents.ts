import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const runtimeEventsV2 = sqliteTable('runtime_events_v2', {
  id: text('id').primaryKey(),
  eventType: text('event_type').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  correlationId: text('correlation_id'),
  dedupeKey: text('dedupe_key'),
  status: text('status').notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  availableAt: text('available_at').notNull(),
  leaseOwner: text('lease_owner'),
  leaseExpiresAt: text('lease_expires_at'),
  lastError: text('last_error'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  processedAt: text('processed_at'),
}, (table) => ({
  readyIdx: index('idx_runtime_events_ready').on(table.status, table.availableAt),
  leaseIdx: index('idx_runtime_events_lease').on(table.status, table.leaseExpiresAt),
  dedupeIdx: uniqueIndex('uq_runtime_events_dedupe').on(table.dedupeKey),
}));

export type RuntimeEventV2 = typeof runtimeEventsV2.$inferSelect;
export type NewRuntimeEventV2 = typeof runtimeEventsV2.$inferInsert;
