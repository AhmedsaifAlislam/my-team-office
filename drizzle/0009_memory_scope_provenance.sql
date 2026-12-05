ALTER TABLE `memories_v2` ADD COLUMN `scope` text NOT NULL DEFAULT 'agent_private';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `project_id` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `source` text NOT NULL DEFAULT 'legacy_import';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `source_ref` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `tags` text NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `metadata` text NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `status` text NOT NULL DEFAULT 'active';
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `supersedes_id` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `expires_at` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `deleted_at` text;
--> statement-breakpoint
ALTER TABLE `memories_v2` ADD COLUMN `updated_at` text;
--> statement-breakpoint
CREATE INDEX `idx_memories_scope` ON `memories_v2` (`scope`, `status`, `created_at`);
--> statement-breakpoint
CREATE INDEX `idx_memories_project` ON `memories_v2` (`project_id`);
