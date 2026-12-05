CREATE TABLE IF NOT EXISTS `agent_jobs_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `kind` text NOT NULL,
  `agent_id` text REFERENCES `agents_v2`(`id`) ON DELETE SET NULL,
  `task_id` text REFERENCES `tasks_v2`(`id`) ON DELETE SET NULL,
  `event_type` text,
  `payload_json` text NOT NULL DEFAULT '{}',
  `status` text NOT NULL DEFAULT 'queued',
  `priority` integer NOT NULL DEFAULT 5,
  `attempts` integer NOT NULL DEFAULT 0,
  `max_attempts` integer NOT NULL DEFAULT 3,
  `available_at` text NOT NULL,
  `locked_by` text,
  `lease_expires_at` text,
  `idempotency_key` text NOT NULL,
  `last_error` text,
  `result_json` text,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  `completed_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_agent_jobs_idempotency` ON `agent_jobs_v2` (`idempotency_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_jobs_queue` ON `agent_jobs_v2` (`status`, `available_at`, `priority`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_jobs_agent` ON `agent_jobs_v2` (`agent_id`, `status`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_agent_jobs_task` ON `agent_jobs_v2` (`task_id`, `status`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `runtime_locks_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `owner_id` text,
  `lease_expires_at` text,
  `updated_at` text NOT NULL
);
