import { sqliteTable, text, integer, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';
import { tasksV2 } from './tasks';

export const agentJobsV2 = sqliteTable('agent_jobs_v2', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull(),
  agentId: text('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  taskId: text('task_id').references(() => tasksV2.id, { onDelete: 'set null' }),
  eventType: text('event_type'),
  payloadJson: text('payload_json').notNull().default('{}'),
  status: text('status').notNull().default('queued'),
  priority: integer('priority').notNull().default(5),
  attempts: integer('attempts').notNull().default(0),
  maxAttempts: integer('max_attempts').notNull().default(3),
  availableAt: text('available_at').notNull(),
  lockedBy: text('locked_by'),
  leaseExpiresAt: text('lease_expires_at'),
  idempotencyKey: text('idempotency_key').notNull(),
  lastError: text('last_error'),
  resultJson: text('result_json'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  completedAt: text('completed_at'),
}, (table) => ({
  idempotencyIdx: uniqueIndex('idx_agent_jobs_idempotency').on(table.idempotencyKey),
  queueIdx: index('idx_agent_jobs_queue').on(table.status, table.availableAt, table.priority, table.createdAt),
  agentIdx: index('idx_agent_jobs_agent').on(table.agentId, table.status, table.createdAt),
  taskIdx: index('idx_agent_jobs_task').on(table.taskId, table.status),
}));

export const runtimeLocksV2 = sqliteTable('runtime_locks_v2', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id'),
  leaseExpiresAt: text('lease_expires_at'),
  updatedAt: text('updated_at').notNull(),
});

export type AgentJobV2 = typeof agentJobsV2.$inferSelect;
export type NewAgentJobV2 = typeof agentJobsV2.$inferInsert;
