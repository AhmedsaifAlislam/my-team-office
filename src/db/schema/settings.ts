import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const settingsV2 = sqliteTable('settings_v2', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export type SettingV2 = typeof settingsV2.$inferSelect;
export type NewSettingV2 = typeof settingsV2.$inferInsert;