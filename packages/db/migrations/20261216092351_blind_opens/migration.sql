CREATE TABLE `blind_opens` (
	`user_id` text NOT NULL,
	`post_id` text NOT NULL,
	`opened_on` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `blind_opens_pk` PRIMARY KEY(`user_id`, `post_id`),
	CONSTRAINT `fk_blind_opens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_blind_opens_post_id_posts_id_fk` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `blind_opens_user_day_idx` ON `blind_opens` (`user_id`,`opened_on`);