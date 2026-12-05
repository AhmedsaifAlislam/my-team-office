ALTER TABLE `activity_events_v2` ADD `kind` text;--> statement-breakpoint
ALTER TABLE `activity_events_v2` ADD `risk_level` text DEFAULT 'low' NOT NULL;--> statement-breakpoint
ALTER TABLE `activity_events_v2` ADD `correlation_id` text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_activity_correlation` ON `activity_events_v2` (`correlation_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_activity_zone` ON `activity_events_v2` (`zone`);
