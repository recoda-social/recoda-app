# 投稿の公開範囲は posts.visibility に持ち、非公開の投稿は本人にだけ見せる

投稿に `visibility`（`public` か `private`。既定は `public`）の列を足す。非公開の投稿は、投稿者本人にだけ見せる。他人からは、無い投稿と同じく見つからない扱いにする。公開範囲は `PATCH /api/posts/:id` で、本人がいつでも切り替えられる。

## 前提

- 削除（`deleted_at`）と非表示（`hidden_at`）は、どちらも「誰にも見せない」状態である。非公開は「本人には見せる」点が違う。
- 他人に見せる一覧の条件は、リレーションの定義に持たせている（[0006](0006-visible-posts-relation-filter.md)）。

## 決めたこと

- **列は日時ではなく、enum の文字列にする**：非公開は本人が何度でも切り替える状態であり、削除や非表示のように「いつそうなったか」を残す理由が無い。将来「フォロワーだけ」などを足すときも、値を増やせば済む。
- **読む条件は「公開されている、または閲覧者本人の投稿」にする**：`apps/api/src/posts/repository.ts` の `visibleTo(viewerId)` と `visibleWhere` に書く。投稿 1 件、プロフィールの一覧、いいねがこの条件を使うので、本人は自分の非公開の投稿を読めて、いいねもできる。
- **リレーション（`users.posts`、`songs.posts`）には `visibility = 'public'` を足す**：これらは他人に見せる一覧のためのものであり、閲覧者を受け取れないからである。
- **似た感想と言葉での検索は、本人の投稿でも非公開を返さない**：他人の感想を探すための機能だからである。
- **非公開にしても埋め込みは消さない**：削除・非表示と違い、公開に戻すことがある。消すと戻すたびに作り直しが要る。検索の SQL（`apps/api/src/embeddings/search.ts`）で除く。統計（`embedding_changes`）にも残るが、感想の分布としては正しい。
- **非公開の投稿は通報できない**：他人からは見えないからである。
- **公開範囲を変えても `updated_at` は変えない**：本文の変更ではないからである（いいねと同じ）。

## マイグレーション

drizzle-kit は、CHECK を足すために `posts` を作り直す SQL（`__new_posts` を作って `DROP TABLE posts`）を出す。`posts` は `likes`、`post_embeddings`、`post_ip_logs` などから `ON DELETE CASCADE` で参照されている。マイグレーションはトランザクションの中で走り、その中では `PRAGMA foreign_keys=OFF` が効かないので、作り直すと関連の行が消える。そのため `20261203175103_post_visibility` は、`ALTER TABLE ... ADD ... CHECK` の 1 文に手で書き換えた。スナップショットは drizzle-kit が出したままなので、次の `generate` で差分は出ない。
