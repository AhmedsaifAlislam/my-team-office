ALTER TABLE `messages_v2` ADD COLUMN `seq` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_messages_channel_sequence` ON `messages_v2` (`channel_id`, `created_at`, `seq`);
