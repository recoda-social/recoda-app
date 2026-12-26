import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { expo } from "@better-auth/expo";
import { betterAuth } from "better-auth/minimal";
import { stripe } from "@better-auth/stripe";
import { oAuthProxy } from "better-auth/plugins";
import { accounts, sessions, subscriptions, users, verifications } from "db";
import { PREMIUM_PLAN } from "../billing/plans.ts";
import { stripeClient } from "../billing/stripe.ts";
import { db } from "../lib/db.ts";
import { createPublicId } from "../lib/id.ts";
import { PENDING_DISPLAY_NAME } from "../users/display-name.ts";
import { requireEnv } from "../lib/env.ts";

const PRODUCTION_HOST = "app.recoda-social.workers.dev";
const PRODUCTION_URL = `https://${PRODUCTION_HOST}`;

const devAllowedHosts = (process.env.DEV_ALLOWED_HOST ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

/** Google が発行したトークンとその期限を NULL にする。 */
const withoutOAuthTokens = <T extends object>(account: T) => ({
  ...account,
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
});

// 初期化の CPU 時間をリクエストごとに使わないよう、モジュールの最上位で 1 回だけ作る。
// BETTER_AUTH_SECRET は、Better Auth が process.env から読む。
// 月額プラン（ADR 0030）。Stripe の鍵を設定した環境（本番と Preview）だけで有効にする。
// Stripe の顧客は、登録時ではなく、初めて契約するときにプラグインが作る（createCustomerOnSignUp: false）。
// Webhook は /api/auth/stripe/webhook で受け、subscriptions の行を同期する。
const stripePlugin = stripeClient
  ? stripe({
      stripeClient,
      stripeWebhookSecret: requireEnv("STRIPE_WEBHOOK_SECRET"),
      createCustomerOnSignUp: false,
      subscription: {
        enabled: true,
        plans: [{ name: PREMIUM_PLAN, priceId: requireEnv("STRIPE_PREMIUM_PRICE_ID") }],
        getCheckoutSessionParams: async () => ({ params: { locale: "ja" } }),
      },
    })
  : null;

type SocialProvidersConfig = {
  google: { clientId: string; clientSecret: string };
  apple?: { clientId: string; clientSecret: string; appBundleIdentifier: string };
};

const socialProviders: SocialProvidersConfig = {
  google: {
    clientId: requireEnv("GOOGLE_CLIENT_ID"),
    clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
  },
};

if (process.env.APPLE_SIGNIN_CLIENT_ID && process.env.APPLE_SIGNIN_CLIENT_SECRET) {
  socialProviders.apple = {
    clientId: process.env.APPLE_SIGNIN_CLIENT_ID,
    clientSecret: process.env.APPLE_SIGNIN_CLIENT_SECRET,
    appBundleIdentifier: "social.recoda.app",
  };
}

export const auth = betterAuth({
  // アプリの URL は、リクエストのホスト名から決める。ホスト名が allowedHosts に無ければ fallback を使う。
  // 本番（app）、Preview（<Preview 名>-app）、ローカル（Vite の開発サーバー）の URL がそれぞれ違うため。
  baseURL: {
    allowedHosts: [
      PRODUCTION_HOST,
      "*-app.recoda-social.workers.dev",
      "localhost:3000",
      ...devAllowedHosts,
    ],
    fallback: PRODUCTION_URL,
  },
  trustedOrigins: [
    "recoda://",
    "exp://",
    "https://appleid.apple.com",
    PRODUCTION_URL,
    "https://*-app.recoda-social.workers.dev",
    "http://localhost:3000",
    ...devAllowedHosts.map((host) => `https://${host}`),
  ],
  // Preview の URL は Preview ごとに変わるが、Google にはリダイレクト URI を完全一致で登録する必要がある。
  // そこで Preview のログインは本番を経由させ、Google には本番の URI だけを登録する（ADR 0008）。
  // OAUTH_PROXY_SECRET を設定した環境（本番と Preview）だけで有効にする。ローカルは自分の URI で直接ログインする。
  plugins: [
    expo(),
    ...(process.env.OAUTH_PROXY_SECRET
      ? [oAuthProxy({ productionURL: PRODUCTION_URL, secret: process.env.OAUTH_PROXY_SECRET })]
      : []),
    ...(stripePlugin ? [stripePlugin] : []),
  ],
  database: drizzleAdapter(db, {
    provider: "sqlite",
    usePlural: true,
    schema: { users, sessions, accounts, verifications, subscriptions },
  }),
  // パスワードのハッシュ計算は Workers の CPU 制限（10ms）を超えるおそれがあるので、OAuth だけにする。
  socialProviders,
  user: {
    additionalFields: {
      // URL に使う ID。登録時にランダムな値を入れ、その後は変えない。
      publicId: {
        type: "string",
        required: true,
        input: false,
        defaultValue: createPublicId,
      },
      bio: { type: "string", required: false, input: false },
      suspendedAt: { type: "date", required: false, input: false },
      isAdmin: { type: "boolean", required: false, input: false, defaultValue: false },
      deletedAt: { type: "date", required: false, input: false },
    },
  },
  // 表示名などの変更は PATCH /api/me だけで受け付ける（入力の検証を 1 か所にするため）。
  disabledPaths: ["/update-user", "/change-email"],
  account: {
    // Google のトークンは保存しない（databaseHooks.account を参照）。ログインのたびに account の行を更新する必要も無い。
    updateAccountOnSignIn: false,
  },
  session: {
    // セッションの確認のたびに DB を読まないよう、署名付きのクッキーに 5 分間保存する。
    // そのため、ログアウトや利用停止が他の端末に反映されるまで最大 5 分かかる。
    cookieCache: { enabled: true, maxAge: 5 * 60, strategy: "compact" },
  },
  databaseHooks: {
    user: {
      // Google のプロフィールの名前と写真の URL は保存しない。users.name と users.image は公開するので、
      // 表示名は仮の名前にして、登録後に利用者が決める（users.nameSetAt が NULL の間、website が決める画面を出す）。
      // 画像は、このサービスが用意したものだけを入れる。
      create: {
        before: async (user) => ({
          data: { ...user, name: PENDING_DISPLAY_NAME, image: null },
        }),
      },
    },
    // ログインの後に Google の API を使わないので、Google が発行したトークンを DB に保存しない。
    // DB の中身が漏れても、Google のアカウントに使えるトークンが含まれないようにする。
    account: {
      create: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
      update: { before: async (account) => ({ data: withoutOAuthTokens(account) }) },
    },
    session: {
      create: {
        // 利用停止中・退会済みのユーザーにはセッションを作らない（ログインを拒否する）。
        before: async (session) => {
          const user = await db.query.users.findFirst({
            where: { id: session.userId },
            columns: { suspendedAt: true, deletedAt: true },
          });
          if (!user || user.suspendedAt || user.deletedAt) {
            return false;
          }
        },
      },
    },
  },
  advanced: {
    // Workers へのリクエストには X-Forwarded-For が付かないので、利用者の IP は CF-Connecting-IP から読む。
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    // Tailscale Serve 等のリバースプロキシ経由（DEV_ALLOWED_HOST 指定時）では、
    // X-Forwarded-Proto: https を信頼して baseURL のプロトコルを https と判定させる。
    trustedProxyHeaders: devAllowedHosts.length > 0,
  },
});

export type Auth = typeof auth;
