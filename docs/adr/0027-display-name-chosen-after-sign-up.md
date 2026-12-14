# 表示名は登録後に利用者が決め、決めた日時を users.name_set_at に持つ

登録時の表示名に、Google のプロフィールの名前を使わない。登録時は仮の名前（`名前未設定`）を入れ、登録後に website の画面で利用者が表示名を決める。決めた日時を `users.name_set_at` に持ち、NULL の間は website が表示名を決める画面だけを出す。

## 前提

- 表示名（`users.name`）は、プロフィールと投稿で他のユーザーに公開する。
- Google のプロフィールの名前は本名であることが多く、利用者がこのサービスで名乗る名前として選んだものではない。
- `users.name` は Better Auth のコアスキーマの列で、NOT NULL である。DB の CHECK 制約で 1 文字以上も求めている。

## 決めたこと

- **登録時の表示名は仮の名前にする**：`apps/api/src/auth/auth.ts` の `databaseHooks.user.create.before` で、`PENDING_DISPLAY_NAME`（`apps/api/src/users/display-name.ts`）を入れる。Google の名前は DB に保存しない。
- **表示名を決めたかどうかは列で持つ**：`PATCH /api/me` で表示名を変えると、`name_set_at` に今の日時を入れる。自己紹介だけを変えたときは入れない。`GET /api/me` は `nameSetAt` を返す。
- **列は真偽値ではなく日時にする**：同じ表の `suspended_at`・`deleted_at` と同じ形にそろえ、いつ決めたかも残す。
- **画面は website のルートで出し分ける**：`apps/website/src/onboarding/DisplayNameGate.tsx` が、ログイン中で `nameSetAt` が null なら、どの URL でも表示名を決める画面を出す。決めた後は `me` のキャッシュが新しくなり、元の画面に戻る。
- **既存のユーザーは決めた扱いにする**：マイグレーション `20261214131447_user_name_set_at` で、`name_set_at` に `created_at` を入れる。既存のユーザーは今の表示名を使い続けてきたからである。

## 検討した他の案

- **表示名が仮の名前と同じかどうかで判断する**：利用者が自分で同じ名前を付けると、画面が出続ける。仮の名前の文言を変えると判断も壊れるので、採用しない。
- **決めるまで `users.name` を NULL にする**：コアスキーマの NOT NULL を外す必要があり、名前を出すすべての箇所で NULL を扱う必要があるので、採用しない。
- **決めたことをブラウザ（localStorage）に記録する**：別の端末やブラウザでは画面がもう一度出るので、採用しない。

## この決定による影響

- 表示名を決める前のユーザーは、投稿などの機能を使えない（website が画面を出さない）。API は制限しないので、API を直接呼べば仮の名前のまま投稿できる。
