// 月額プラン（docs/adr/0030-premium-plan-with-better-auth-stripe.md）。

/** @better-auth/stripe に渡すプランの名前。subscriptions.plan に入る。 */
export const PREMIUM_PLAN = "premium";

/** 契約中とみなす Stripe のサブスクリプションの状態。past_due（支払いの失敗）は含めない。 */
export const ACTIVE_SUBSCRIPTION_STATUSES = ["active", "trialing"];

/** RevenueCat の Entitlement の ID。モバイルの月額・年額の商品はこれに付ける。 */
export const RECODA_PRO_ENTITLEMENT = "recoda_pro";

/** 契約中とみなすモバイル IAP（RevenueCat）の状態。 */
export const ACTIVE_IAP_STATUSES = ["active", "grace_period"] as const;

export type IapStore = "app_store" | "play_store";

export type IapSubscriptionStatus =
  | "active"
  | "grace_period"
  | "billing_retry"
  | "expired"
  | "revoked";

export type SubscriptionSource = "stripe" | IapStore | null;

/** 退会時に解約する状態。支払いが失敗している契約も、Stripe が再請求しないよう解約する。 */
export const CANCELABLE_SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
];
