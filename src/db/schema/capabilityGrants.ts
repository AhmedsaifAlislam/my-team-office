import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';

export const capabilityGrantsV2 = sqliteTable('capability_grants_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  capability: text('capability').notNull(),
  resourceScope: text('resource_scope').notNull().default('*'),
  grantedBy: text('granted_by').notNull(),
  reason: text('reason'),
  expiresAt: text('expires_at'),
  revokedAt: text('revoked_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  agentCapabilityIdx: index('idx_capability_grants_agent_capability').on(table.agentId, table.capability, table.revokedAt),
  expiryIdx: index('idx_capability_grants_expiry').on(table.expiresAt),
}));

export type CapabilityGrantV2 = typeof capabilityGrantsV2.$inferSelect;
export type NewCapabilityGrantV2 = typeof capabilityGrantsV2.$inferInsert;
