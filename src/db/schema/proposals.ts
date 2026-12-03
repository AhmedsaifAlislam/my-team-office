import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { discussions } from './discussions';
import { agents } from './agents';

export const proposals = sqliteTable('proposals_v2', {
  id: text('id').primaryKey(),
  discussionId: text('discussion_id').references(() => discussions.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  critiqueNotes: text('critique_notes').notNull(),
  proposedByAgentIds: text('proposed_by_agent_ids').notNull(),
  targetPath: text('target_path'),
  decisionStatus: text('decision_status').notNull().default('pending_saif'),
  saifNote: text('saif_note'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export type Proposal = typeof proposals.$inferSelect;
export type NewProposal = typeof proposals.$inferInsert;