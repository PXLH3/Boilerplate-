CREATE TABLE `admin_verification` (
	`session_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`code_hash` text,
	`expires_at` integer NOT NULL,
	`attempts` integer NOT NULL,
	`sends` integer NOT NULL,
	`window_started_at` integer NOT NULL,
	`sent_at` integer NOT NULL,
	`verified_until` integer,
	FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `email_log` (
	`id` text PRIMARY KEY NOT NULL,
	`recipient` text NOT NULL,
	`subject` text NOT NULL,
	`status` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `email_log_created_at_idx` ON `email_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `email_log_recipient_idx` ON `email_log` (`recipient`);--> statement-breakpoint
CREATE TABLE `error_log` (
	`id` text PRIMARY KEY NOT NULL,
	`method` text NOT NULL,
	`route` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `error_log_created_at_idx` ON `error_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `experiment` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`locale` text NOT NULL,
	`variants` text NOT NULL,
	`base_rate` real NOT NULL,
	`target` integer NOT NULL,
	`created_at` integer NOT NULL,
	`stopped_at` integer,
	`results` text
);
--> statement-breakpoint
CREATE TABLE `experiment_visitor` (
	`experiment_id` text NOT NULL,
	`visitor` text NOT NULL,
	`variant` integer NOT NULL,
	`day` text NOT NULL,
	`clicked` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`experiment_id`, `visitor`),
	FOREIGN KEY (`experiment_id`) REFERENCES `experiment`(`id`) ON UPDATE no action ON DELETE cascade
);
