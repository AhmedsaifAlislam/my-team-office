import { sqliteTable, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { officeMovementsV2 } from './officeMovements';

/**
 * Durable spatial reservations for active office movement routes.
 * Each movement reserves a conservative grid around its full swept path.
 * Terminal movement transitions release these rows transactionally.
 */
export const officeMovementReservationsV2 = sqliteTable('office_movement_reservations_v2', {
  id: text('id').primaryKey(),
  movementId: text('movement_id').notNull().references(() => officeMovementsV2.id, { onDelete: 'cascade' }),
  reservationKey: text('reservation_key').notNull(),
  status: text('status').notNull().default('active'),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
  releasedAt: text('released_at'),
}, (table) => ({
  movementStatusIdx: index('idx_office_movement_reservations_movement_status').on(table.movementId, table.status),
  activeReservationIdx: uniqueIndex('uq_office_movement_reservations_active_key')
    .on(table.reservationKey).where(sql`${table.status} = 'active'`),
  expiryIdx: index('idx_office_movement_reservations_expiry').on(table.status, table.expiresAt),
}));

export type OfficeMovementReservationV2 = typeof officeMovementReservationsV2.$inferSelect;
export type NewOfficeMovementReservationV2 = typeof officeMovementReservationsV2.$inferInsert;
