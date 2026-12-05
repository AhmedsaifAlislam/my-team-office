ALTER TABLE `memories_v2` ADD COLUMN `scope` text NOT NULL DEFAULT 'agent_private';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `project_id` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `source` text NOT NULL DEFAULT 'legacy';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `source_id` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `tags` text NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `provenance` text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `status` text NOT NULL DEFAULT 'active';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `retention_until` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `updated_at` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `archived_at` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `access_count` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE `memories_v2` SET `updated_at` = `created_at` WHERE `updated_at` = '';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_scope_status` ON `memories_v2` (`scope`, `status`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_project` ON `memories_v2` (`project_id`, `status`);
