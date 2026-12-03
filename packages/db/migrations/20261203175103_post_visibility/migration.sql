-- drizzle-kit は CHECK を足すために posts を作り直す SQL を出すが、posts は likes・post_embeddings・
-- post_ip_logs などから ON DELETE CASCADE で参照されている。マイグレーションはトランザクションの中で走り、
-- その中では PRAGMA foreign_keys=OFF が効かないので、DROP TABLE posts で関連の行が消えてしまう。
-- そのため、列と CHECK を ALTER TABLE ADD COLUMN の 1 文で足すように手で書き換えた。
ALTER TABLE `posts` ADD `visibility` text DEFAULT 'public' NOT NULL CONSTRAINT "posts_visibility" CHECK("visibility" in ('public', 'private'));
