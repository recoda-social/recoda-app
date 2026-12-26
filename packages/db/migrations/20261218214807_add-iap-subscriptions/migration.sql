CREATE TABLE `iap_subscriptions` (
	`id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`store` text NOT NULL,
	`product_id` text NOT NULL,
	`entitlement_id` text NOT NULL,
	`status` text NOT NULL,
	`expires_at` integer,
	`original_transaction_id` text NOT NULL,
	`last_event_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_iap_subscriptions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `revenuecat_webhook_events` (
	`event_id` text PRIMARY KEY,
	`received_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `iap_subscriptions_user_id_idx` ON `iap_subscriptions` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `iap_subscriptions_original_tx_uidx` ON `iap_subscriptions` (`original_transaction_id`);