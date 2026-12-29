CREATE TABLE `withdrawal` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`contract_id` text NOT NULL,
	`item` text NOT NULL,
	`concluded_at` integer NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`locale` text NOT NULL,
	`acknowledged_at` integer,
	`reminded_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `withdrawal_contract_id_unique` ON `withdrawal` (`contract_id`);--> statement-breakpoint
CREATE INDEX `withdrawal_organization_id_idx` ON `withdrawal` (`organization_id`);--> statement-breakpoint
CREATE INDEX `withdrawal_created_at_idx` ON `withdrawal` (`created_at`);--> statement-breakpoint
ALTER TABLE `sales_order` ADD `subscription_id` text;--> statement-breakpoint
CREATE INDEX `sales_order_subscription_id_idx` ON `sales_order` (`subscription_id`);