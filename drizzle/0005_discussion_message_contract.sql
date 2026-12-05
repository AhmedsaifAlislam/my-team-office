ALTER TABLE `discussion_messages_v2` ADD `role` text DEFAULT 'agent' NOT NULL;--> statement-breakpoint
ALTER TABLE `discussion_messages_v2` ADD `seq` integer DEFAULT 0 NOT NULL;
