CREATE TABLE IF NOT EXISTS `tasks_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`project` text,
	`assignee_id` text,
	`status` text DEFAULT 'INBOX' NOT NULL,
	`priority` text DEFAULT 'medium' NOT NULL,
	`due_at` text,
	`created_by` text NOT NULL,
	`evidence` text,
	`next_action` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tasks_assignee_status` ON `tasks_v2` (`assignee_id`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tasks_project_status` ON `tasks_v2` (`project`,`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_tasks_created_by` ON `tasks_v2` (`created_by`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `channels_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text,
	`participant_ids` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `messages_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`channel_id` text NOT NULL,
	`sender_type` text NOT NULL,
	`sender_id` text,
	`content` text NOT NULL,
	`meta` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_messages_channel` ON `messages_v2` (`channel_id`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `inbox_items_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`raw_text` text,
	`attachments` text DEFAULT '[]' NOT NULL,
	`structured` text DEFAULT '[]' NOT NULL,
	`best_serial_image` text,
	`status` text DEFAULT 'new' NOT NULL,
	`error` text,
	`created_at` text NOT NULL,
	`processed_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_inbox_status` ON `inbox_items_v2` (`status`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_inbox_created_at` ON `inbox_items_v2` (`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `orders_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`inbox_id` text,
	`order_ref` text,
	`erp_order_id` text,
	`customer_name` text,
	`phone` text,
	`address` text,
	`device_type` text,
	`brand` text,
	`model` text,
	`serial` text,
	`serial2` text,
	`production_date` text,
	`warranty_status` text,
	`complaint` text,
	`technician` text,
	`parts` text,
	`cost` real,
	`status` text DEFAULT 'draft' NOT NULL,
	`confidence` real DEFAULT 0 NOT NULL,
	`missing_fields` text DEFAULT '[]' NOT NULL,
	`conflicts` text DEFAULT '[]' NOT NULL,
	`maintenance_result` text,
	`erp_payload` text,
	`injection_result` text,
	`raw_text` text,
	`auto_approve` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_orders_status` ON `orders_v2` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_orders_serial` ON `orders_v2` (`serial`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `approvals_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`order_id` text,
	`agent_id` text,
	`payload` text DEFAULT '{}' NOT NULL,
	`risk` text DEFAULT 'medium' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`note` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_approvals_status` ON `approvals_v2` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_approvals_order` ON `approvals_v2` (`order_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `memories_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`kind` text NOT NULL,
	`content` text NOT NULL,
	`importance` integer DEFAULT 5 NOT NULL,
	`embedding` text,
	`order_id` text,
	`created_at` text NOT NULL,
	`last_accessed_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_agent` ON `memories_v2` (`agent_id`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_memories_order` ON `memories_v2` (`order_id`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `audit_log_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text,
	`action` text NOT NULL,
	`target` text,
	`details` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_audit_created_at` ON `audit_log_v2` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_audit_actor` ON `audit_log_v2` (`actor`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `usage_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text,
	`model` text NOT NULL,
	`prompt_tokens` integer DEFAULT 0 NOT NULL,
	`completion_tokens` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_usage_created_at` ON `usage_v2` (`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_usage_agent` ON `usage_v2` (`agent_id`,`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `settings_v2` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `bridge_jobs_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`result` text,
	`error` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_bridge_jobs_type_status` ON `bridge_jobs_v2` (`type`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_bridge_jobs_status` ON `bridge_jobs_v2` (`status`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `windows_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text,
	`bounds` text,
	`state` text DEFAULT 'open' NOT NULL,
	`metadata` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_windows_user` ON `windows_v2` (`user_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_windows_type` ON `windows_v2` (`type`);
