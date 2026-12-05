ALTER TABLE `discussions_v2` ADD COLUMN `title` text;
--> statement-breakpoint
UPDATE `discussions_v2` SET `title` = `topic` WHERE `title` IS NULL OR trim(`title`) = '';
