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
