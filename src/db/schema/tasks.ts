import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const tasksV2 = sqliteTable('tasks_v2', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  project: text('project'),
  assigneeId: text('assignee_id'),
  status: text('status').notNull().default('INBOX'),
  priority: text('priority').notNull().default('medium'),
  dueAt: text('due_at'),
  createdBy: text('created_by').notNull(),
  evidence: text('evidence'),
  nextAction: text('next_action'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  completedAt: text('completed_at'),
  assignmentVersion: integer('assignment_version').notNull().default(0),
}, (table) => ({
  assigneeStatusIdx: index('idx_tasks_assignee_status').on(table.assigneeId, table.status),
  projectStatusIdx: index('idx_tasks_project_status').on(table.project, table.status),
  createdByIdx: index('idx_tasks_created_by').on(table.createdBy),
}));

export type TaskV2 = typeof tasksV2.$inferSelect;
export type NewTaskV2 = typeof tasksV2.$inferInsert;