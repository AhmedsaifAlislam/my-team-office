CREATE TABLE IF NOT EXISTS `office_movements_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `agent_id` text NOT NULL REFERENCES `agents_v2`(`id`) ON DELETE CASCADE,
  `source` text NOT NULL DEFAULT 'manual',
  `source_zone` text NOT NULL,
  `target_zone` text NOT NULL,
  `origin_x` integer NOT NULL,
  `origin_y` integer NOT NULL,
  `destination_x` integer NOT NULL,
  `destination_y` integer NOT NULL,
  `waypoints_json` text NOT NULL DEFAULT '[]',
  `duration_ms` integer NOT NULL,
  `status` text NOT NULL DEFAULT 'queued',
  `actor_id` text NOT NULL,
  `task_id` text,
  `idempotency_key` text NOT NULL,
  `correlation_id` text NOT NULL,
  `failure_code` text,
  `failure_message` text,
  `created_at` text NOT NULL,
  `started_at` text,
  `estimated_arrival_at` text,
  `arrived_at` text,
  `cancelled_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_office_movements_idempotency` ON `office_movements_v2` (`idempotency_key`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_office_movements_agent_status` ON `office_movements_v2` (`agent_id`, `status`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_office_movements_created` ON `office_movements_v2` (`created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_office_movements_correlation` ON `office_movements_v2` (`correlation_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_office_movements_active_agent` ON `office_movements_v2` (`agent_id`) WHERE `status` IN ('queued', 'moving');
