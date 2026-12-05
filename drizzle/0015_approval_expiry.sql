ALTER TABLE `approvals_v2` ADD COLUMN `expires_at` text;
--> statement-breakpoint
UPDATE `approvals_v2`
SET `risk` = 'high'
WHERE `type` = 'erp_injection' AND `risk` IN ('low', 'medium');
--> statement-breakpoint
UPDATE `approvals_v2`
SET `expires_at` = CASE
  WHEN `risk` = 'critical' THEN strftime('%Y-%m-%dT%H:%M:%fZ', `created_at`, '+4 hours')
  WHEN `risk` = 'high' THEN strftime('%Y-%m-%dT%H:%M:%fZ', `created_at`, '+24 hours')
  WHEN `risk` = 'low' THEN strftime('%Y-%m-%dT%H:%M:%fZ', `created_at`, '+7 days')
  ELSE strftime('%Y-%m-%dT%H:%M:%fZ', `created_at`, '+72 hours')
END
WHERE `expires_at` IS NULL;
