# ブラインド CD の開封回数を増やす月額プランは、Better Auth の Stripe プラグインで売る

ブラインド CD を 1 日に開ける回数を増やす方法として、感想の投稿（いまの「1 件ごとに +3 回」）に加えて、月額のプランを売る。決済には Stripe を直接使い、Better Auth の公式プラグイン `@better-auth/stripe` で、Stripe の顧客とサブスクリプションを `users` に結び付ける。プランを契約中かどうかは、Webhook で同期した DB の `subscriptions` 表から判定する。

## 前提

- ブラインド CD の開封の上限は、`apps/api/src/posts/usecases/blind-quota.ts` が、日本時間の 1 日ごとに「基本の回数 ＋ その日の投稿数 × 3 回」で計算している。
- 利用者のほとんどは日本に住んでいると見込む。プランの価格は月数百円を想定する。
- 認証は Better Auth で、API は Cloudflare Workers で動く（apps/api/src/auth/auth.ts）。website は Web アプリであり、App Store などのアプリ内課金は対象外である。

## 理由

### 1. Merchant of Record（MoR）ではなく、Stripe を直接使う

- MoR（Polar、Paddle、Stripe Managed Payments など）の主な利点は、海外の売上税や VAT の申告を代わりに行うことである。利用者がほぼ国内なら、この利点はほとんど効かない。Stripe Managed Payments は、日本の売り手には国内の税務を代行しない。
- 月数百円のプランでは、1 件ごとの固定の手数料が重い。Polar の手数料は 4% ＋ $0.40 であり、$0.40（約 60 円）は売上の 2 割近くになる。Stripe の国内カードの手数料は 3.6% で、固定の手数料が無い。

### 2. 決済の組み込みは、自前で書かずに Better Auth のプラグインに任せる

- プラグインが、Stripe の顧客の作成、Checkout のセッションの作成、Webhook の署名の検証、サブスクリプションの状態の DB への同期、Customer Portal（解約やカードの変更の画面）への遷移を受け持つ。自前で書くと、これらとその不具合の扱いをすべて自分で持つことになる。
- 署名の検証は非同期の `constructEventAsync` で行われるので、Workers でも動く。
- Webhook は `/api/auth/stripe/webhook` で受ける。`/api/*` は Worker が先に処理する（apps/api/cloudflare.config.ts の `runWorkerFirst`）ので、設定を変える必要は無い。

### 3. Stripe の顧客は、登録時ではなく、初めて契約するときに作る

- `createCustomerOnSignUp` は `false` にする。登録のたびに Stripe の API を呼ぶと、ログインの処理が Stripe の障害の影響を受け、契約しない利用者の顧客も Stripe に溜まる。代理のプロフィール（docs/adr/0029-managed-profiles-for-admins.md）の顧客も作られてしまう。
- プラグインは、顧客を持たない利用者が契約するときに顧客を作る。

### 4. 契約中かどうかは、リクエストごとに Stripe へ問い合わせず、DB で判定する

- 開封のたびに Stripe の API を呼ぶと、遅くなり、Stripe のレート制限と障害の影響も受ける。
- `subscriptions` 表で、`status` が `active` か `trialing` の行があれば契約中とみなし、その日の上限にプランの回数を加える。投稿のボーナスとは足し合わせる。

### 5. 開封の回数券は売らない

- 前払いで回数券を売ると、資金決済法の「前払式支払手段」に当たるおそれがあり、未使用の残高の管理や届出が必要になりうる。月額で上限を上げる形なら、この問題が起きない。

## 実装

- API：`apps/api/src/auth/auth.ts` の `plugins` に `stripe()` を加える。`STRIPE_SECRET_KEY` を設定した環境だけで有効にする（ローカルでは鍵が無くても動かすため。OAuth のプロキシと同じ扱い）。プランの価格の ID は `STRIPE_PREMIUM_PRICE_ID` で渡す。
- 本番は Stripe の本番の鍵、Preview は Stripe のテストモードの鍵を使う。
- DB：プラグインが求める `users.stripe_customer_id` 列と `subscriptions` 表を `packages/db` のスキーマに加える。
- 上限の計算：`blind-quota.ts` に、契約中ならプランの回数を加える処理を足す。
- website：残り回数が 0 になったときの案内に、「感想を書いて +3 回」と並べて「月額プランで増やす」を出す。契約中の利用者には、Customer Portal への入口を出す。
- 特定商取引法に基づく表記のページを用意する。

## 検討した他の案

- **Polar（`@polar-sh/better-auth`）**：Better Auth のプラグインがあり、MoR でもある。しかし、理由 1 のとおり固定の手数料が重く、国内向けでは MoR の利点が小さいので、採用しない。海外の利用者が増えたら、改めて検討する。
- **Stripe Managed Payments**：手数料に上乗せがあり、日本の売り手には国内の税務を代行しないので、採用しない。
- **Paddle、Lemon Squeezy**：Better Auth との統合が薄く、少額のプランでは割高なので、採用しない。
- **Stripe の SDK で自前に組み込む**：理由 2 のとおり、プラグインで足りるので、採用しない。

## この決定による影響

- 消費税の申告と、特定商取引法の表記は、自分で行う。
- 契約の状態は Webhook で同期するので、Webhook が届くまでの数秒間は、契約の直後でも上限が増えていないことがある。
- Better Auth と `@better-auth/stripe` は、同じ版にそろえて上げる必要がある。
