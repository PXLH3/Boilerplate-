CREATE TABLE `free_claim` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`user_key` text NOT NULL,
	`email_key` text NOT NULL,
	`network_key` text,
	`month` text NOT NULL,
	`created_at` integer NOT NULL,
	`released_at` integer
);
--> statement-breakpoint
CREATE INDEX `free_claim_user_key_idx` ON `free_claim` (`user_key`);--> statement-breakpoint
CREATE INDEX `free_claim_email_key_idx` ON `free_claim` (`email_key`);--> statement-breakpoint
CREATE INDEX `free_claim_network_key_idx` ON `free_claim` (`network_key`);--> statement-breakpoint
CREATE INDEX `free_claim_month_idx` ON `free_claim` (`month`);