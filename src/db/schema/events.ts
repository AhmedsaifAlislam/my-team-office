import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';

export const activityEvents = sqliteTable('activity_events_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  eventType: text('event_type').notNull(),
  zone: text('zone'),
  summary: text('summary').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
});

export type ActivityEvent = typeof activityEvents.$inferSelect;
export type NewActivityEvent = typeof activityEvents.$inferInsert;