import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const requestMetricsV2 = sqliteTable('request_metrics_v2', {
  id: text('id').primaryKey(),
  method: text('method').notNull(),
  route: text('route').notNull(),
  statusCode: integer('status_code').notNull(),
  durationMs: integer('duration_ms').notNull(),
  correlationId: text('correlation_id'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  routeTimeIdx: index('idx_request_metrics_route_time').on(table.route, table.createdAt),
  statusTimeIdx: index('idx_request_metrics_status_time').on(table.statusCode, table.createdAt),
  createdAtIdx: index('idx_request_metrics_created_at').on(table.createdAt),
}));

export type RequestMetricV2 = typeof requestMetricsV2.$inferSelect;
export type NewRequestMetricV2 = typeof requestMetricsV2.$inferInsert;
