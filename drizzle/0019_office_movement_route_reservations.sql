CREATE TABLE IF NOT EXISTS `office_movement_reservations_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `movement_id` text NOT NULL REFERENCES `office_movements_v2`(`id`) ON DELETE CASCADE,
  `reservation_key` text NOT NULL,
  `status` text DEFAULT 'active' NOT NULL,
  `expires_at` text NOT NULL,
  `created_at` text NOT NULL,
  `released_at` text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_office_movement_reservations_movement_status`
ON `office_movement_reservations_v2` (`movement_id`, `status`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_office_movement_reservations_active_key`
ON `office_movement_reservations_v2` (`reservation_key`)
WHERE `status` = 'active';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_office_movement_reservations_expiry`
ON `office_movement_reservations_v2` (`status`, `expires_at`);
