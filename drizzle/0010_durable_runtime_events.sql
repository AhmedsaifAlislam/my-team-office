CREATE TABLE IF NOT EXISTS `runtime_events_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `event_type` text NOT NULL,
  `payload_json` text NOT NULL DEFAULT '{}',
  `correlation_id` text,
  `dedupe_key` text,
  `status` text NOT NULL DEFAULT 'pending',
  `attempts` integer NOT NULL DEFAULT 0,
  `available_at` text NOT NULL,
  `lease_owner` text,
  `lease_expires_at` text,
  `last_error` text,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL,
  `processed_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runtime_events_ready` ON `runtime_events_v2` (`status`, `available_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_runtime_events_lease` ON `runtime_events_v2` (`status`, `lease_expires_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_runtime_events_dedupe` ON `runtime_events_v2` (`dedupe_key`);
