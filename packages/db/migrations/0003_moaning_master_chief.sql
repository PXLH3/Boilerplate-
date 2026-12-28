CREATE TABLE `billing_profile` (
	`organization_id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`legal_name` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`postal_code` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`country` text DEFAULT '' NOT NULL,
	`vat_number` text DEFAULT '' NOT NULL,
	`registration_number` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organization`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `newsletter_subscriber` (
	`email` text PRIMARY KEY NOT NULL,
	`locale` text NOT NULL,
	`token` text NOT NULL,
	`confirmed_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `newsletter_subscriber_token_unique` ON `newsletter_subscriber` (`token`);--> statement-breakpoint
CREATE INDEX `newsletter_subscriber_created_at_idx` ON `newsletter_subscriber` (`created_at`);--> statement-breakpoint
CREATE TABLE `sales_order` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`kind` text NOT NULL,
	`stripe_id` text NOT NULL,
	`payment_intent_id` text,
	`item` text NOT NULL,
	`amount` integer NOT NULL,
	`tax` integer NOT NULL,
	`refunded` integer DEFAULT 0 NOT NULL,
	`currency` text NOT NULL,
	`status` text DEFAULT 'paid' NOT NULL,
	`buyer_name` text NOT NULL,
	`buyer_email` text NOT NULL,
	`invoice_url` text,
	`shipping_address` text,
	`shipped_at` integer,
	`tracking_number` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_order_stripe_id_unique` ON `sales_order` (`stripe_id`);--> statement-breakpoint
CREATE INDEX `sales_order_organization_id_idx` ON `sales_order` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sales_order_created_at_idx` ON `sales_order` (`created_at`);--> statement-breakpoint
CREATE INDEX `sales_order_payment_intent_idx` ON `sales_order` (`payment_intent_id`);--> statement-breakpoint
ALTER TABLE `user` ADD `account_type` text DEFAULT 'individual' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `company_name` text;--> statement-breakpoint
ALTER TABLE `user` ADD `terms_accepted_at` integer;