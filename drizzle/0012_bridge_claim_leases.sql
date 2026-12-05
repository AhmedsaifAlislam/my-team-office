ALTER TABLE `bridge_jobs_v2` ADD COLUMN `claim_token_hash` text;
--> statement-breakpoint
ALTER TABLE `bridge_jobs_v2` ADD COLUMN `claimed_at` text;
--> statement-breakpoint
ALTER TABLE `bridge_jobs_v2` ADD COLUMN `claim_expires_at` text;
--> statement-breakpoint
ALTER TABLE `bridge_jobs_v2` ADD COLUMN `claimed_by` text;
UPDATE `bridge_jobs_v2` SET `claim_expires_at` = CURRENT_TIMESTAMP WHERE `status` = 'claimed' AND `claim_expires_at` IS NULL;
