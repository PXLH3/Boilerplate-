CREATE TABLE `alert` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `alert_created_at_idx` ON `alert` (`created_at`);