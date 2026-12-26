# 008: モバイルアプリ（`apps/mobile`）構築・共通化仕様書

Web（`apps/website`）と同時ローンチする React Native（Expo）モバイルアプリ `apps/mobile` の設計・共通化境界・バックエンド拡張・実装フェーズをまとめる。コーディングエージェントへの委託仕様として、このまま各フェーズを順に実装できる粒度で定義する。

> 課金（Stripe と RevenueCat）は、実装から削除した（docs/adr/0034-remove-blind-open-limit.md）。以下の課金の記述は、削除前の計画である。

## 1. 目的とスコープ

- `apps/mobile` に Expo（React Native）アプリを新設し、iOS / Android を Web と同時ローンチする。
- ドメイン用語は `GLOSSARY.md` に準拠する（投稿、投稿主、公開範囲、似た感想、閲覧期限、共有、共有済みの投稿、リンクプレビュー）。
- エラー処理は `AGENTS.md` に従い、`errore`（Errors as Values）を `apps/mobile` および新規共通パッケージにも適用する。
- **対象機能（モバイル）**:
  - 認証（Google + Sign in with Apple）・オンボーディング（表示名設定）
  - チャット形式の投稿作成・曲検索・下書き支援（draft-assist）
  - 似た感想の閲覧・スワイプリール・30 秒試聴
  - ブラインド CD（3D 開封体験 + リアルタイム摩擦/剥離 SFX + ハプティクス）
  - 投稿詳細・共有済みの投稿（Universal Links / App Links）・履歴・プロフィール
  - 月額プラン（`premium`）の契約・管理（RevenueCat IAP + Web Stripe 契約とのクロスプラットフォーム両立）
- **対象外（Web 専用）**:
  - 管理画面（`apps/website/src/routes/admin.tsx`）

## 2. 技術スタック（確定）

| カテゴリ                   | 採用技術                                                                                                   | 備考・前提条件                                                                                                                      |
| :------------------------- | :--------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| **ランタイム / SDK**       | Expo SDK 59（Beta / React Native 0.89）                                                                    | New Architecture 必須。**Expo Go 不可・Development Build（`expo-dev-client` + `expo-build-properties`）前提**                       |
| **コンパイラ**             | React Compiler                                                                                             | Expo / Babel 設定で有効化                                                                                                           |
| **ルーティング**           | `expo-router` + `expo-router/native-tabs`                                                                  | iOS 26+ Liquid Glass ネイティブタブバー対応、Universal Links / App Links 対応                                                       |
| **ネイティブ UI**          | `@expo/ui`, `expo-glass-effect`                                                                            | Liquid Glass 表現・ネイティブ質感パーツに部分適用                                                                                   |
| **スタイリング**           | `react-native-unistyles` v3                                                                                | `packages/tokens` の Light / Dark トークンを `StyleSheet.configure` に流し込む                                                      |
| **リスト / 入力**          | `@legendapp/list`（LegendList）, `react-native-keyboard-controller`                                        | `ChatThread`・履歴・リール等。Android 16 Edge-to-Edge 前提で safe area / keyboard insets を処理                                     |
| **アニメーション / 並列**  | `react-native-reanimated` v4, `react-native-gesture-handler`, `react-native-worklets`                      | Reanimated 4 + Worklets 基盤（`nitro-fetch`・`pulsar`・ジェスチャーと共有）                                                         |
| **3D / 描画**              | `react-native-skia` v3, `react-native-wgpu`, `three`                                                       | パッケージ名は `@shopify/react-native-skia` ではなく **`react-native-skia`**。Android `minSdkVersion >= 26` + Vulkan 1.1、iOS 15.1+ |
| **音声**                   | `expo-audio`（＋必要に応じ `expo-media-session`）, `react-native-audio-api`                                | 30 秒試聴は `expo-audio`、ブラインド CD の物理合成 SFX は `react-native-audio-api`                                                  |
| **ハプティクス**           | `react-native-pulsar`                                                                                      | MIT。`Presets.System` + `useRealtimeComposer`（摩擦）+ `usePatternComposer`（剥離）。Worklet 直接駆動                               |
| **通信 / 状態**            | `react-native-nitro-fetch`, `react-native-nitro-modules`, `@tanstack/react-query`, `hono/client`, `errore` | Hono RPC（`api` の型）のカスタム `fetch` に `nitro-fetch` を注入                                                                    |
| **永続化**                 | `expo-secure-store`, `expo-sqlite`（同期 `localStorage` API）または Nitro `react-native-mmkv`              | 認証セッションは `expo-secure-store` 必須。ドラフト・ミュート・Query キャッシュは同期 KVS                                           |
| **認証**                   | `better-auth`, `@better-auth/expo`, `expo-web-browser`, `expo-auth-session`, `expo-apple-authentication`   | App Store 審査 4.8 対応のため Sign in with Apple 必須                                                                               |
| **課金**                   | RevenueCat（`react-native-purchases`）                                                                     | iOS / Android IAP を担当し、Web（`@better-auth/stripe`）と自前 DB で権限統合                                                        |
| **メディア / 共有 / 運用** | `expo-image`, `expo-sharing`, `expo-clipboard`, `expo-font`, `expo-updates`, EAS Build / Submit / Observe  | Web と同一フォント（Bricolage Grotesque / Figtree / Zen Kaku Gothic New）を同梱                                                     |

## 3. モノレポ構成と共通化境界

既存の `packages/`（`compound`, `db`, `lint-config`, `utils`）に以下の 2 パッケージを追加し、Web と Mobile で共通コアを共有する。

- **`packages/tokens`**: StyleX にも Unistyles にも依存しない純粋なトークン定数（Light / Dark カラーパレット、スペーシング、角丸、タイポグラフィ、モーション定数）。
- **`packages/app-core`**: DOM / React Native 固有 API を含まない API クライアント基盤、Query/Mutation 定義、ドメインフック、Blind CD の 3D/SFX コア、およびプラットフォームアダプタ型定義。

### Web / Mobile 境界とアダプタ設計（9 領域）

| #   | 領域                       | `packages/app-core`（共通）                                                                                                                                                                                                               | `apps/website`（Web 実装）                                                    | `apps/mobile`（Mobile 実装）                                                                                                           |
| :-- | :------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **API / Query**            | `createApiClient` ファクトリ、`readApi`、`ApiNetworkError` / `ApiResponseError`、`toQueryFn` / `toMutationFn` / `fromMutateAsync` / `errorOf`、各ドメイン Query/Mutation（`posts`, `profile`, `draft-assist`, `listening-logs`, `admin`） | `baseUrl: "/"`、標準 `fetch`、`sessionStorage` 代理プロフィール               | 環境別絶対 URL、`react-native-nitro-fetch`、`@better-auth/expo` の Cookie ヘッダ注入                                                   |
| 2   | **認証**                   | `AuthContext` 型、セッション契約、オンボーディング要否判定（`nameSetAt`）                                                                                                                                                                 | `better-auth/react` + `@better-auth/stripe/client`                            | `better-auth/react` + `@better-auth/expo/client` + `expo-secure-store` + Apple Sign-In                                                 |
| 3   | **課金**                   | `PREMIUM_PLAN` 定数、エラー型（`PremiumCheckoutError` / `BillingPortalError`）、課金状態フック契約                                                                                                                                        | Stripe Checkout / Customer Portal（`lib/billing.ts`）                         | RevenueCat 購入・復元・OS サブスク設定遷移（Web 契約済み時の二重課金ガード含む）                                                       |
| 4   | **同期ストレージ**         | ストレージキー定数（`recoda:acting-profile`, `recoda:reel-muted`, 下書きキー）、`SyncStorage` アダプタ型、`useSyncExternalStore` 購読基盤                                                                                                 | `window.localStorage` / `sessionStorage`                                      | `expo-sqlite` 同期 `localStorage` API または Nitro `react-native-mmkv`                                                                 |
| 5   | **音声再生**               | 再生状態マシン（`use-playback-state`）、エラー型（`playback-errors`）、トランスポート制御契約、試聴ログ送信                                                                                                                               | `<audio>`（iOS Safari 無音 WAV `unlock()` 込み）+ MusicKit JS                 | `expo-audio`（＋ロック画面制御）。Apple Music フル再生は別フェーズまたは初回 30 秒試聴のみ                                             |
| 6   | **Blind CD（3D + SFX）**   | `blind-cd-props`, `use-blind-feed`, `use-blind-quota`, `createBlindCDAsset` のジオメトリ・階層・物理計算、`blind-cd-sfx` の Web Audio 合成コア                                                                                            | HTML `<canvas>` `CanvasTexture`、GLSL `ShaderMaterial`、`window.AudioContext` | **Skia v3 オフスクリーン Canvas → WebGPU テクスチャ**、WebGPU シェーダー（TSL/WGSL）、`react-native-audio-api` + `react-native-pulsar` |
| 7   | **投稿の共有**             | 共有済みマーク API + Query キャッシュ更新（`postQuery`, `["users", "posts"]`）+ 共有タイトル生成                                                                                                                                          | `navigator.share` / `navigator.clipboard`、`window.location.origin`           | RN `Share.share` / `expo-clipboard`、固定公開オリジン URL                                                                              |
| 8   | **チャット・投稿ロジック** | `song-trigger`, `draft-assist-copy`, `history-groups`, `use-composer-draft`, `use-song-search`, `use-post-submission`, `use-draft-assist-*`, `use-empty-hints`, `use-writing-review`                                                      | DOM 計測（`use-chat-viewport-lock`, `use-composer-popover-height`）           | `react-native-keyboard-controller` + `LegendList` スクロール制御                                                                       |
| 9   | **デザイントークン**       | `packages/tokens` の生 TS オブジェクト                                                                                                                                                                                                    | StyleX `defineVars` / `defineConsts` にマッピング                             | Unistyles v3 `themes: { light, dark }` にマッピング                                                                                    |

### 共通化しない領域（各アプリで独立実装）

- ルーティング（TanStack Router vs Expo Router + `NativeTabs`）
- 画面コンポーネント・モーダル・ポップオーバー（`@ui-sdk/react` + StyleX vs Unistyles + `@expo/ui` + `LegendList`）
- ジェスチャー・画面遷移（View Transitions API vs Reanimated v4 + Gesture Handler + Worklets）
- 管理画面（`routes/admin.tsx` は Web 専用）

## 4. バックエンド拡張仕様（`apps/api`・`packages/db`）

### 4.1 認証（`@better-auth/expo` + Sign in with Apple）

- `apps/api/src/auth/auth.ts`:
  - `@better-auth/expo` プラグインを追加し、モバイルのカスタムスキーム（例：`recoda://`）および開発用 Expo URL を `trustedOrigins` に許可する。
  - `socialProviders.apple` を追加する（必要な環境変数 `APPLE_SIGNIN_CLIENT_ID` / `APPLE_SIGNIN_CLIENT_SECRET` 等を `apps/api/.env.example` と `env.ts` に定義）。
  - 既存の `databaseHooks`（`PENDING_DISPLAY_NAME` 設定、OAuth トークン非保存、利用停止/退会ユーザーのセッション拒否）は Apple ログインにもそのまま適用する。

### 4.2 課金両立（Stripe Web + RevenueCat IAP）

- **DB スキーマ（`packages/db/src/schema/billing.ts`）**:
  - 既存の Stripe 用 `subscriptions` テーブルは維持しつつ、`iapSubscriptions` テーブルを追加する。
  - 主なカラム：`id`, `userId`（`users.id` 参照）, `store`（`"app_store" | "play_store"`）, `productId`, `entitlementId`, `status`（`"active" | "grace_period" | "billing_retry" | "expired" | "revoked"` 等）, `expiresAt`, `originalTransactionId`（ユニーク制約）, `createdAt`, `updatedAt`。
- **Webhook 受信（`apps/api/src/billing/`）**:
  - `POST /api/billing/revenuecat/webhook` を新設。
  - Authorization ヘッダ（または HMAC 署名）を検証し、`app_user_id`（= Better Auth `user.id`）と `event.id` による冪等処理で `iapSubscriptions` を upsert する。
- **権限判定の一本化（`apps/api/src/billing/repository.ts`）**:
  - `hasActivePremium({ db, userId })` を「Stripe `subscriptions` が有効 **OR** `iapSubscriptions` が有効（`status` が有効かつ `expiresAt > now`）」に変更する。
  - クライアント向けに契約ソース情報（`{ active: boolean, source: "stripe" | "app_store" | "play_store" | null, expiresAt: string | null }`）を返すエンドポイントを用意する。
- **二重課金防止・退会時の扱い**:
  - `source === "stripe"` のユーザーにはモバイルで購入ボタンを出さず「Web で契約中」と表示する（逆も同様）。
  - 退会ユースケース（`apps/api/src/billing/usecases/cancel-subscriptions.ts`）は Stripe のみ自動解約し、IAP 契約中の場合はストア側での解約が必要である旨を UI で案内する（Apple / Google IAP はサーバーから強制解約不可）。

### 4.3 ディープリンク（Universal Links / App Links）

- `apps/api`（または配信オリジン）から以下を配信し、共有済みの投稿（`/posts/:postId`）をモバイルアプリで直接開けるようにする：
  - `/.well-known/apple-app-site-association`
  - `/.well-known/assetlinks.json`

## 5. Blind CD モバイル実装仕様（3D + SFX + Haptics）

1. **テクスチャ生成のアダプタ化**:
   - `apps/website/src/discover/blindCd/createBlindCDAsset.ts` 内の `THREE.CanvasTexture`（封筒・シール・ライナーノーツ・CD ラベル・normal/roughness マップ等）を、プラットフォーム別テクスチャファクトリインターフェース経由に切り出す。
   - Mobile では `react-native-skia` v3 のオフスクリーン Canvas で描画し、`react-native-wgpu`（WebGPU）共有デバイス上でゼロコピーテクスチャとして Three.js に渡す。
2. **CD 裏面シェーダーの WebGPU 対応**:
   - `createCDDataShaderMaterial()` の GLSL `THREE.ShaderMaterial` を Three.js TSL（WebGL / WebGPU 両対応）へ移行するか、プラットフォーム別マテリアルファクトリで WebGPU（WGSL）版を提供する。
3. **SFX 合成とオーディオセッション共存**:
   - `apps/website/src/discover/blind-cd-sfx.ts` のコアを `packages/app-core` へ移動し、`AudioContext` コンストラクタと `SyncStorage` を注入する設計にする。
   - Mobile では `react-native-audio-api` の `AudioContext` を渡し、iOS オーディオセッションを `playback` + 他音声とミックス可能（`mixWithOthers` 相当）に設定して、30 秒試聴（`expo-audio`）やバックグラウンド音楽を止めないようにする。
4. **ハプティクス同期（`react-native-pulsar`）**:
   - パック表面の摩擦（`updateCoverRub`）：`useRealtimeComposer` で指速度 `speedNormalized` と素材（`kraft` / `sheet` / `plastic`）に応じて振幅・周波数を Worklet から連続変調。
   - シール剥離（`updateSealPeel` / `playSealPeel` / `playSealPeelDetach`）：`usePatternComposer` でマイクロ破断スナップと切り離しポップを SFX に同期発火。
   - 通常 UI（いいね・タブ切替・投稿完了）：`Presets.System` を使用。

## 6. モノレポ・ツールチェーン統合（`vp` / `pnpm` 12 / CI）

- **`pnpm-workspace.yaml`**:
  - `apps/*`・`packages/*` により `apps/mobile`, `packages/tokens`, `packages/app-core` は自動認識される。
  - `overrides` の `typescript: "catalog:"`（`^7.0.2`）や `catalog:` の `react: ^19.3.1` が Expo SDK 59 / RN 0.89 / Metro 0.88 と衝突しないか Phase 1 で最優先検証する（衝突する場合は `apps/mobile` 側または `catalog:` の調整方針を記録）。
- **ネイティブビルド（SwiftPM / Android / プリビルド・RNrepo）**:
  - SDK 59 は iOS で SwiftPM がデフォルト。`expo-build-properties` で Android `minSdkVersion: 26`、iOS `deploymentTarget: "16.4"`（SDK 59 下限）を設定する。
  - プリビルド高速化: React Native 0.84+ プリビルド（`RCT_USE_PREBUILT_RNCORE` / `RCT_USE_RN_DEP`）、Expo SDK 58–59 プリビルド（`EXPO_USE_PRECOMPILED_MODULES`）、Skia v3 バイナリ取得（`REACT_NATIVE_SKIA_BINARIES_URL`）、および **RNrepo（`@rnrepo/expo-config-plugin` + `@rnrepo/build-tools` + `.fingerprintignore`）** を導入する。
  - RN 0.88+ の Variable Fonts 対応により、`Bricolage Grotesque` / `Figtree` の Variable Font をそのまま同梱できる。
- **モバイル固有 UI 方針**:
  - Web のトップページにあるブラインド CD への導線（`DiscoverPreview`）はモバイルでは置かず、`NativeTabs` の 1 タブ（CD）として独立させる。
  - モバイル各画面ではナビゲーションヘッダーを表示しない（`headerShown: false`）。
- **Lint / Format / Knip（`vite.config.ts`, `knip.json`）**:
  - `vite.config.ts` の `lint.overrides` に `apps/mobile/src` と `packages/app-core/src` を追加し、`errore` ルール（`errore/no-exceptions`, `errore/wrap-query-fn`, `errore/wrap-api-call`, `errore/wrap-mutate-async`）を適用、`@stylexjs/*` ルールは `apps/mobile`・`packages/*` で無効化する。
  - `knip.json` に新規ワークスペースを登録し、各フェーズ完了時に `vp run ready` が通る状態を維持する。

## 7. 実装フェーズと完了条件

### Phase 1: `apps/mobile` スキャフォールド & ビルド疎通

- `apps/mobile` を Expo SDK 59 で作成（`expo-router`, `NativeTabs`, `Unistyles v3`, `Reanimated v4`, `Worklets`, `Gesture Handler`, `LegendList`, `Keyboard Controller`, `Nitro Fetch`, `Skia v3`, `react-native-wgpu`, `three`, `react-native-audio-api`, `react-native-pulsar`, `expo-audio`, `expo-image`, `expo-secure-store`, `expo-sqlite`, `react-native-purchases`, React Compiler）。
- `expo prebuild` および iOS / Android の Development Build が通ることを確認。
- `vite.config.ts`・`knip.json` を更新し、`vp run ready` が成功すること。

### Phase 2: `packages/tokens`・`packages/app-core` の切り出し

- `apps/website/src` から 3 章の共通領域を `packages/tokens`・`packages/app-core` へ段階的に抽出。
- `apps/website` はアダプタ経由で共通パッケージを利用する形に差し替え、既存の `vp test`・`vp run ready` がすべて緑であることを確認。

### Phase 3: バックエンド拡張（認証・課金・ディープリンク）

- `apps/api`: `@better-auth/expo`、`socialProviders.apple`、RevenueCat Webhook、`iapSubscriptions` マイグレーション、`hasActivePremium` 統合、契約ソース返却 API、`.well-known` 配信を追加。
- Webhook 冪等性・`hasActivePremium`（Stripe OR IAP）・退会処理の単体テストを追加し、`vp run ready` を通す。

### Phase 4: モバイル主要画面・機能の実装

- `NativeTabs` + `@expo/ui` / `expo-glass-effect` によるナビゲーションシェルと Liquid Glass UI。
- Google + Apple ログイン、オンボーディング、チャット投稿（`LegendList` + `react-native-keyboard-controller` + 曲検索 + draft-assist）、30 秒試聴（`expo-audio`）、似た感想・リール、投稿詳細・共有、履歴、プロフィール、RevenueCat 課金（二重課金ガード込み）。

### Phase 5: Blind CD モバイル実装

- Skia v3 オフスクリーンテクスチャファクトリ + Three.js WebGPU（`react-native-wgpu`）描画 + シェーダー対応。
- `react-native-audio-api`（`blind-cd-sfx` 共有コア + オーディオセッション共存設定）と `react-native-pulsar`（`useRealtimeComposer` / `usePatternComposer`）の統合。

### Phase 6: ローンチ準備

- EAS Build / Submit / `expo-updates` / EAS Observe 設定。
- Universal Links / App Links の実機疎通、RevenueCat Sandbox（iOS / Android）と Stripe テスト環境のクロスプラットフォーム契約同期確認、Maestro E2E シナリオ整備。
