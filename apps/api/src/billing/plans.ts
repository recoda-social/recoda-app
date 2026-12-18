// 月額プラン（docs/adr/0030-premium-plan-with-better-auth-stripe.md）。

/** @better-auth/stripe に渡すプランの名前。subscriptions.plan に入る。 */
export const PREMIUM_PLAN = "premium";

/** 月額プランの契約中に、ブラインド CD を 1 日に開ける回数へ加える回数。 */
export const PREMIUM_BONUS_OPENS = 5;

/** 契約中とみなす Stripe のサブスクリプションの状態。past_due（支払いの失敗）は含めない。 */
export const ACTIVE_SUBSCRIPTION_STATUSES = ["active", "trialing"];

/** 退会時に解約する状態。支払いが失敗している契約も、Stripe が再請求しないよう解約する。 */
export const CANCELABLE_SUBSCRIPTION_STATUSES = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
];
