import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const agents = sqliteTable('agents_v2', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  roleTitle: text('role_title').notNull(),
  roleCode: text('role_code').notNull(),
  personaPrompt: text('persona_prompt').notNull(),
  criticalLens: text('critical_lens').notNull(),
  modelId: text('model_id').notNull(),
  fallbackModelId: text('fallback_model_id'),
  zone: text('zone').notNull().default('desk'),
  status: text('status').notNull().default('idle'),
  energy: integer('energy').notNull().default(85),
  morale: integer('morale').notNull().default(85),
  canMutateApps: integer('can_mutate_apps', { mode: 'boolean' }).notNull().default(false),
  color: text('color').notNull().default('#38bdf8'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const desks = sqliteTable('desks_v2', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  agentId: text('agent_id')
    .notNull()
    .references(() => agents.id, { onDelete: 'cascade' }),
  x: integer('x').notNull(),
  y: integer('y').notNull(),
  workstationSlot: integer('workstation_slot').notNull().default(0),
  isOccupied: integer('is_occupied', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  workstationSlotUnique: uniqueIndex('uq_desks_workstation_slot').on(table.workstationSlot),
}));

export type Agent = typeof agents.$inferSelect;
export type NewAgent = typeof agents.$inferInsert;
export type Desk = typeof desks.$inferSelect;
export type NewDesk = typeof desks.$inferInsert;