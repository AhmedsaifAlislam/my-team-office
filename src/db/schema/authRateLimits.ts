import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const authRateLimitsV2 = sqliteTable('auth_rate_limits_v2', {
  keyHash: text('key_hash').primaryKey(),
  attempts: integer('attempts').notNull().default(0),
  windowStartedAt: text('window_started_at').notNull(),
  blockedUntil: text('blocked_until'),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  blockedIdx: index('idx_auth_rate_limits_blocked').on(table.blockedUntil),
  windowIdx: index('idx_auth_rate_limits_window').on(table.windowStartedAt),
}));

export type AuthRateLimitV2 = typeof authRateLimitsV2.$inferSelect;
