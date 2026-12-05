CREATE TABLE IF NOT EXISTS `auth_rate_limits_v2` (
  `key_hash` text PRIMARY KEY NOT NULL,
  `attempts` integer NOT NULL DEFAULT 0,
  `window_started_at` text NOT NULL,
  `blocked_until` text,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_auth_rate_limits_blocked` ON `auth_rate_limits_v2` (`blocked_until`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_auth_rate_limits_window` ON `auth_rate_limits_v2` (`window_started_at`);
