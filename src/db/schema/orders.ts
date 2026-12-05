import { sqliteTable, text, integer, real, index } from 'drizzle-orm/sqlite-core';

export const ordersV2 = sqliteTable('orders_v2', {
  id: text('id').primaryKey(),
  inboxId: text('inbox_id'),
  orderRef: text('order_ref'),
  erpOrderId: text('erp_order_id'),
  customerName: text('customer_name'),
  phone: text('phone'),
  address: text('address'),
  deviceType: text('device_type'),
  brand: text('brand'),
  model: text('model'),
  serial: text('serial'),
  serial2: text('serial2'),
  productionDate: text('production_date'),
  warrantyStatus: text('warranty_status'),
  complaint: text('complaint'),
  technician: text('technician'),
  parts: text('parts'),
  cost: real('cost'),
  status: text('status').notNull().default('draft'),
  confidence: real('confidence').notNull().default(0),
  missingFields: text('missing_fields').notNull().default('[]'),
  conflicts: text('conflicts').notNull().default('[]'),
  maintenanceResult: text('maintenance_result'),
  erpPayload: text('erp_payload'),
  injectionResult: text('injection_result'),
  rawText: text('raw_text'),
  autoApprove: integer('auto_approve', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (table) => ({
  statusIdx: index('idx_orders_status').on(table.status, table.createdAt),
  serialIdx: index('idx_orders_serial').on(table.serial),
}));

export type OrderV2 = typeof ordersV2.$inferSelect;
export type NewOrderV2 = typeof ordersV2.$inferInsert;