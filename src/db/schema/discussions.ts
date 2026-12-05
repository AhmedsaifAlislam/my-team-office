import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { agents } from './agents';

export const discussions = sqliteTable('discussions_v2', {
  id: text('id').primaryKey(),
  title: text('title'),
  topic: text('topic').notNull(),
  contextSource: text('context_source').notNull(),
  locationZone: text('location_zone').notNull().default('boardroom'),
  status: text('status').notNull().default('open'),
  currentPhase: text('current_phase').notNull().default('proposal'),
  initiatorId: text('initiator_id')
    .notNull()
    .references(() => agents.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const discussionMessages = sqliteTable('discussion_messages_v2', {
  id: text('id').primaryKey(),
  discussionId: text('discussion_id')
    .notNull()
    .references(() => discussions.id, { onDelete: 'cascade' }),
  // Null for human/owner messages; role identifies the actor type.
  agentId: text('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
  replyToMessageId: text('reply_to_message_id'),
  role: text('role').notNull().default('agent'),
  phase: text('phase').notNull(),
  stance: text('stance').notNull().default('analysis'),
  content: text('content').notNull(),
  risksFound: text('risks_found').notNull().default('[]'),
  seq: integer('seq').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export type Discussion = typeof discussions.$inferSelect;
export type NewDiscussion = typeof discussions.$inferInsert;
export type DiscussionMessage = typeof discussionMessages.$inferSelect;
export type NewDiscussionMessage = typeof discussionMessages.$inferInsert;