ALTER TABLE `desks_v2` ADD COLUMN `workstation_slot` integer NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE `desks_v2` AS current
SET `workstation_slot` = (
  SELECT COUNT(*) - 1
  FROM `desks_v2` AS preceding
  WHERE preceding.`created_at` < current.`created_at`
     OR (preceding.`created_at` = current.`created_at` AND preceding.`id` <= current.`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `uq_desks_workstation_slot`
ON `desks_v2` (`workstation_slot`);
