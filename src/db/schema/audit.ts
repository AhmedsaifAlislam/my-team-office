import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const auditLogV2 = sqliteTable('audit_log_v2', {
  id: text('id').primaryKey(),
  actor: text('actor'),
  action: text('action').notNull(),
  target: text('target'),
  details: text('details'),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  createdAtIdx: index('idx_audit_created_at').on(table.createdAt),
  actorIdx: index('idx_audit_actor').on(table.actor),
}));

export type AuditLogV2 = typeof auditLogV2.$inferSelect;
export type NewAuditLogV2 = typeof auditLogV2.$inferInsert;