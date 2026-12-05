CREATE TABLE `discussion_messages_v2_new` (
  `id` text PRIMARY KEY NOT NULL,
  `discussion_id` text NOT NULL,
  `agent_id` text,
  `reply_to_message_id` text,
  `role` text DEFAULT 'agent' NOT NULL,
  `phase` text NOT NULL,
  `stance` text DEFAULT 'analysis' NOT NULL,
  `content` text NOT NULL,
  `risks_found` text DEFAULT '[]' NOT NULL,
  `seq` integer DEFAULT 0 NOT NULL,
  `created_at` text NOT NULL,
  FOREIGN KEY (`discussion_id`) REFERENCES `discussions_v2`(`id`) ON UPDATE no action ON DELETE cascade,
  FOREIGN KEY (`agent_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `discussion_messages_v2_new` (
  `id`, `discussion_id`, `agent_id`, `reply_to_message_id`, `role`,
  `phase`, `stance`, `content`, `risks_found`, `seq`, `created_at`
)
SELECT
  `id`, `discussion_id`, CASE WHEN `agent_id` = 'saif-user' THEN NULL ELSE `agent_id` END,
  `reply_to_message_id`, CASE WHEN `agent_id` = 'saif-user' THEN 'user' ELSE `role` END,
  `phase`, `stance`, `content`, `risks_found`, `seq`, `created_at`
FROM `discussion_messages_v2`;
--> statement-breakpoint
DROP TABLE `discussion_messages_v2`;
--> statement-breakpoint
ALTER TABLE `discussion_messages_v2_new` RENAME TO `discussion_messages_v2`;
