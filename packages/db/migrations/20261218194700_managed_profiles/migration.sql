ALTER TABLE `users` ADD `managed_by` text REFERENCES users(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `users_managed_by_idx` ON `users` (`managed_by`);