import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';

export const channelsV2 = sqliteTable('channels_v2', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  name: text('name'),
  participantIds: text('participant_ids').notNull().default('[]'),
  createdAt: text('created_at').notNull(),
});

export const messagesV2 = sqliteTable('messages_v2', {
  id: text('id').primaryKey(),
  channelId: text('channel_id').notNull(),
  senderType: text('sender_type').notNull(),
  senderId: text('sender_id'),
  content: text('content').notNull(),
  meta: text('meta'),
  seq: integer('seq').notNull().default(0),
  createdAt: text('created_at').notNull(),
}, (table) => ({
  channelIdx: index('idx_messages_channel').on(table.channelId, table.createdAt),
  channelSequenceIdx: index('idx_messages_channel_sequence').on(table.channelId, table.createdAt, table.seq),
}));

export type ChannelV2 = typeof channelsV2.$inferSelect;
export type NewChannelV2 = typeof channelsV2.$inferInsert;
export type MessageV2 = typeof messagesV2.$inferSelect;
export type NewMessageV2 = typeof messagesV2.$inferInsert;