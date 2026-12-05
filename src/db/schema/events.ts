import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';

export const activityEvents = sqliteTable('activity_events_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  zone: text('zone'),
  kind: text('kind'),
  summary: text('summary').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  riskLevel: text('risk_level').notNull().default('low'),
  correlationId: text('correlation_id'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  agentTimeIdx: index('idx_activity_agent_time').on(table.agentId, table.createdAt),
  typeTimeIdx: index('idx_activity_type_time').on(table.eventType, table.createdAt),
  correlationIdx: index('idx_activity_correlation').on(table.correlationId),
  zoneIdx: index('idx_activity_zone').on(table.zone),
}));

export type ActivityEvent = typeof activityEvents.$inferSelect;
export type NewActivityEvent = typeof activityEvents.$inferInsert;