CREATE TABLE `agents_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`role_title` text NOT NULL,
	`role_code` text NOT NULL,
	`persona_prompt` text NOT NULL,
	`critical_lens` text NOT NULL,
	`model_id` text NOT NULL,
	`fallback_model_id` text,
	`zone` text DEFAULT 'desk' NOT NULL,
	`status` text DEFAULT 'idle' NOT NULL,
	`energy` integer DEFAULT 85 NOT NULL,
	`morale` integer DEFAULT 85 NOT NULL,
	`can_mutate_apps` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `desks_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`agent_id` text NOT NULL,
	`x` integer NOT NULL,
	`y` integer NOT NULL,
	`is_occupied` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `discussions_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`topic` text NOT NULL,
	`context_source` text NOT NULL,
	`location_zone` text DEFAULT 'boardroom' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`current_phase` text DEFAULT 'proposal' NOT NULL,
	`initiator_id` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`initiator_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `discussion_messages_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`discussion_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`reply_to_message_id` text,
	`phase` text NOT NULL,
	`stance` text DEFAULT 'analysis' NOT NULL,
	`content` text NOT NULL,
	`risks_found` text DEFAULT '[]' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`discussion_id`) REFERENCES `discussions_v2`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `proposals_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`discussion_id` text,
	`title` text NOT NULL,
	`summary` text NOT NULL,
	`critique_notes` text NOT NULL,
	`proposed_by_agent_ids` text NOT NULL,
	`target_path` text,
	`decision_status` text DEFAULT 'pending_saif' NOT NULL,
	`saif_note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`discussion_id`) REFERENCES `discussions_v2`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `activity_events_v2` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text,
	`event_type` text NOT NULL,
	`zone` text,
	`summary` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agents_v2`(`id`) ON UPDATE no action ON DELETE set null
);