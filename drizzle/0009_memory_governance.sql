ALTER TABLE `memories_v2` ADD COLUMN `source` text NOT NULL DEFAULT 'manual';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `source_ref` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `visibility` text NOT NULL DEFAULT 'private';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `tags` text NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `content_hash` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `expires_at` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `deleted_at` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `updated_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
UPDATE `memories_v2` SET `updated_at` = `created_at` WHERE `updated_at` = '';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_active_scope` ON `memories_v2` (`agent_id`, `visibility`, `deleted_at`, `expires_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `memory_revisions_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `memory_id` text NOT NULL REFERENCES `memories_v2`(`id`) ON DELETE CASCADE,
  `agent_id` text NOT NULL,
  `revised_by` text,
  `previous_content` text NOT NULL,
  `new_content` text NOT NULL,
  `reason` text,
  `created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memory_revisions_memory` ON `memory_revisions_v2` (`memory_id`, `created_at`);
