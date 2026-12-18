import { sql } from "drizzle-orm";
import { index, integer, snakeCase, text } from "drizzle-orm/sqlite-core";
import { users } from "./auth.ts";

// @better-auth/stripe（1.7.30）の subscription モデル。列と型はプラグインの getSchema に合わせている。
// 契約中かどうかは、この表を Webhook で同期した値で判定する（docs/adr/0030-premium-plan-with-better-auth-stripe.md）。

const nowMs = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const timestamp = () => integer({ mode: "timestamp_ms" });

export const subscriptions = snakeCase.table(
  "subscriptions",
  {
    id: text().primaryKey(),
    plan: text().notNull(), // プランの名前（apps/api/src/billing/plans.ts）
    // 契約したユーザーの内部 ID。組織の契約は使わないので、常に users を指す（このサービス独自の外部キー）
    referenceId: text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    stripeCustomerId: text(),
    stripeSubscriptionId: text(),
    // Stripe のサブスクリプションの状態（incomplete・active・trialing・past_due・canceled など）
    status: text().default("incomplete").notNull(),
    periodStart: timestamp(),
    periodEnd: timestamp(),
    trialStart: timestamp(),
    trialEnd: timestamp(),
    cancelAtPeriodEnd: integer({ mode: "boolean" }).default(false),
    cancelAt: timestamp(),
    canceledAt: timestamp(),
    endedAt: timestamp(),
    seats: integer(),
    billingInterval: text(),
    stripeScheduleId: text(),
    // このサービス独自
    createdAt: timestamp().default(nowMs).notNull(),
  },
  (t) => [
    index("subscriptions_reference_id_idx").on(t.referenceId), // 契約中かどうかの判定用
    index("subscriptions_stripe_subscription_id_idx").on(t.stripeSubscriptionId), // Webhook の照合用
  ],
);
