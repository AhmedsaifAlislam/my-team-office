import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';
import { tasksV2 } from './tasks';

export const capabilityGrantsV2 = sqliteTable('capability_grants_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  taskId: text('task_id').references(() => tasksV2.id, { onDelete: 'cascade' }),
  capability: text('capability').notNull(),
  resource: text('resource').notNull(),
  grantedBy: text('granted_by').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('active'),
  maxUses: integer('max_uses').notNull().default(1),
  usedCount: integer('used_count').notNull().default(0),
  startsAt: text('starts_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  agentCapabilityIdx: index('idx_capability_agent_capability').on(table.agentId, table.capability, table.status),
  resourceIdx: index('idx_capability_resource').on(table.capability, table.resource),
  expiryIdx: index('idx_capability_expiry').on(table.status, table.expiresAt),
  taskIdx: index('idx_capability_task').on(table.taskId),
}));

export type CapabilityGrantV2 = typeof capabilityGrantsV2.$inferSelect;
export type NewCapabilityGrantV2 = typeof capabilityGrantsV2.$inferInsert;
