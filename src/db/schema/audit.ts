import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const auditLogV2 = sqliteTable('audit_log_v2', {
  id: text('id').primaryKey(),
  actor: text('actor'),
  action: text('action').notNull(),
  target: text('target'),
  details: text('details'),
  createdAt: text('created_at').notNull(),
  // Null for legacy rows created before the hash-chain migration.
  chainSequence: integer('chain_sequence'),
  previousHash: text('previous_hash'),
  entryHash: text('entry_hash'),
}, (table) => ({
  createdAtIdx: index('idx_audit_created_at').on(table.createdAt),
  actorIdx: index('idx_audit_actor').on(table.actor),
  chainSequenceUnique: uniqueIndex('idx_audit_chain_sequence').on(table.chainSequence),
  previousHashUnique: uniqueIndex('idx_audit_previous_hash').on(table.previousHash),
  entryHashUnique: uniqueIndex('idx_audit_entry_hash').on(table.entryHash),
}));

export type AuditLogV2 = typeof auditLogV2.$inferSelect;
export type NewAuditLogV2 = typeof auditLogV2.$inferInsert;
