import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { agents } from './agents';

export const officeMovementsV2 = sqliteTable('office_movements_v2', {
  id: text('id').primaryKey(),
  agentId: text('agent_id').notNull().references(() => agents.id, { onDelete: 'cascade' }),
  source: text('source').notNull().default('manual'),
  sourceZone: text('source_zone').notNull(),
  targetZone: text('target_zone').notNull(),
  originX: integer('origin_x').notNull(),
  originY: integer('origin_y').notNull(),
  destinationX: integer('destination_x').notNull(),
  destinationY: integer('destination_y').notNull(),
  waypointsJson: text('waypoints_json').notNull().default('[]'),
  durationMs: integer('duration_ms').notNull(),
  status: text('status').notNull().default('queued'),
  actorId: text('actor_id').notNull(),
  taskId: text('task_id'),
  idempotencyKey: text('idempotency_key').notNull(),
  correlationId: text('correlation_id').notNull(),
  failureCode: text('failure_code'),
  failureMessage: text('failure_message'),
  createdAt: text('created_at').notNull(),
  startedAt: text('started_at'),
  estimatedArrivalAt: text('estimated_arrival_at'),
  arrivedAt: text('arrived_at'),
  cancelledAt: text('cancelled_at'),
}, (table) => ({
  agentStatusIdx: index('idx_office_movements_agent_status').on(table.agentId, table.status),
  createdIdx: index('idx_office_movements_created').on(table.createdAt),
  correlationIdx: index('idx_office_movements_correlation').on(table.correlationId),
  idempotencyIdx: uniqueIndex('uq_office_movements_idempotency').on(table.idempotencyKey),
  activeAgentIdx: uniqueIndex('uq_office_movements_active_agent').on(table.agentId).where(sql`${table.status} IN ('queued', 'moving')`),
  activeDestinationIdx: uniqueIndex('uq_office_movements_active_destination').on(table.targetZone, table.destinationX, table.destinationY).where(sql`${table.status} IN ('queued', 'moving')`),
}));

export type OfficeMovementV2 = typeof officeMovementsV2.$inferSelect;
export type NewOfficeMovementV2 = typeof officeMovementsV2.$inferInsert;
