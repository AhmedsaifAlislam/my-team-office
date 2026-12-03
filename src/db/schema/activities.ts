import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

export const agentActivitiesV2 = sqliteTable('agent_activities_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull(),
  zone: text('zone').notNull(),
  kind: text('kind').notNull().default('autonomous_tick'),
  summary: text('summary').notNull(),
  riskLevel: text('risk_level').notNull().default('low'),
  createdAt: text('created_at').notNull(),
});

export type AgentActivityV2 = typeof agentActivitiesV2.$inferSelect;
export type NewAgentActivityV2 = typeof agentActivitiesV2.$inferInsert;
