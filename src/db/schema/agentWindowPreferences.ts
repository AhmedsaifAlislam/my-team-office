import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';

export const agentWindowPreferences = sqliteTable('agent_window_preferences_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  windowId: text('window_id').notNull(),
  visible: integer('visible', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  collapsed: integer('collapsed', { mode: 'boolean' }).notNull().default(false),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({ agentIdx: index('agent_window_preferences_agent_idx').on(table.agentId) }));

export type AgentWindowPreference = typeof agentWindowPreferences.$inferSelect;
export type NewAgentWindowPreference = typeof agentWindowPreferences.$inferInsert;
