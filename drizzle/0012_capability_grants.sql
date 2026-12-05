CREATE TABLE IF NOT EXISTS `capability_grants_v2` (
  `id` text PRIMARY KEY NOT NULL,
  `agent_id` text NOT NULL REFERENCES `agents_v2`(`id`) ON DELETE CASCADE,
  `capability` text NOT NULL,
  `resource_scope` text NOT NULL DEFAULT '*',
  `granted_by` text NOT NULL,
  `reason` text,
  `expires_at` text,
  `revoked_at` text,
  `created_at` text NOT NULL,
  `updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_capability_grants_agent_capability`
  ON `capability_grants_v2` (`agent_id`, `capability`, `revoked_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_capability_grants_expiry`
  ON `capability_grants_v2` (`expires_at`);
