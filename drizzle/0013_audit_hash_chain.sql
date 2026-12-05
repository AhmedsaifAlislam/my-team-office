ALTER TABLE `audit_log_v2` ADD COLUMN `chain_sequence` integer;
--> statement-breakpoint
ALTER TABLE `audit_log_v2` ADD COLUMN `previous_hash` text;
--> statement-breakpoint
ALTER TABLE `audit_log_v2` ADD COLUMN `entry_hash` text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_audit_chain_sequence`
  ON `audit_log_v2` (`chain_sequence`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_audit_previous_hash`
  ON `audit_log_v2` (`previous_hash`);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `idx_audit_entry_hash`
  ON `audit_log_v2` (`entry_hash`);
