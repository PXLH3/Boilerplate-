CREATE TABLE `backup_run` (
	`day` text PRIMARY KEY NOT NULL,
	`files` integer NOT NULL,
	`bytes` integer NOT NULL,
	`copied` integer NOT NULL,
	`finished_at` integer NOT NULL
);
