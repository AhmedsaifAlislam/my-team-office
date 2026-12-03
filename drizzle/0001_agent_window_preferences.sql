CREATE TABLE `agent_window_preferences_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `agent_id` text NOT NULL,
  `window_id` text NOT NULL,
  `visible` integer DEFAULT true NOT NULL,
  `sort_order` integer DEFAULT 0 NOT NULL,
  `collapsed` integer DEFAULT false NOT NULL,
  `updated_at` text NOT NULL,
  FOREIGN KEY (`agent_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `agent_window_preferences_agent_idx` ON `agent_window_preferences_v2` (`agent_id`);
--> statement-breakpoint
INSERT OR IGNORE INTO `activity_events_v2`
  (`id`, `agent_id`, `event_type`, `zone`, `summary`, `payload_json`, `created_at`)
SELECT
  'migrated-' || `id`, `agent_id`, `kind`, `zone`, `summary`,
  json_object('riskLevel', `risk_level`), `created_at`
FROM `agent_activities_v2`;
