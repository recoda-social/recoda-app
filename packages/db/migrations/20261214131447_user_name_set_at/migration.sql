ALTER TABLE `users` ADD `name_set_at` integer;
--> statement-breakpoint
-- 既存のユーザーは、今の表示名を使い続けてきたので、決めた扱いにする（表示名を決める画面を出さない）。
UPDATE `users` SET `name_set_at` = `created_at` WHERE `name_set_at` IS NULL;
