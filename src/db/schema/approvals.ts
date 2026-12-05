import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const approvalsV2 = sqliteTable('approvals_v2', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  orderId: text('order_id'),
  agentId: text('agent_id'),
  payload: text('payload').notNull().default('{}'),
  risk: text('risk').notNull().default('medium'),
  status: text('status').notNull().default('pending'),
  decidedBy: text('decided_by'),
  decidedAt: text('decided_at'),
  note: text('note'),
  createdAt: text('created_at').notNull(),
  expiresAt: text('expires_at'),
}, (table) => ({
  statusIdx: index('idx_approvals_status').on(table.status, table.createdAt),
  orderIdx: index('idx_approvals_order').on(table.orderId),
}));

export type ApprovalV2 = typeof approvalsV2.$inferSelect;
export type NewApprovalV2 = typeof approvalsV2.$inferInsert;