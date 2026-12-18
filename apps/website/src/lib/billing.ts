import { createTaggedError } from "errore";
import { authClient } from "./auth-client";

// 月額プラン（docs/adr/0030-premium-plan-with-better-auth-stripe.md）。
// API の apps/api/src/billing/plans.ts の PREMIUM_PLAN と同じ名前にする。
const PREMIUM_PLAN = "premium";

export class PremiumCheckoutError extends createTaggedError({
  name: "PremiumCheckoutError",
  message: "月額プランの申し込みの画面を開けませんでした",
}) {}

export class BillingPortalError extends createTaggedError({
  name: "BillingPortalError",
  message: "月額プランの管理の画面を開けませんでした",
}) {}

/**
 * Stripe Checkout へ移り、月額プランを申し込む。成功すると、Better Auth がその URL へ画面を移す。
 * 申し込みを終えるか取りやめると、今の画面に戻る。
 */
export async function startPremiumCheckout(): Promise<PremiumCheckoutError | null> {
  const here = window.location.href;
  const result = await authClient.subscription
    .upgrade({ plan: PREMIUM_PLAN, successUrl: here, cancelUrl: here })
    .catch((error: unknown) => new PremiumCheckoutError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  if (result.error) {
    return new PremiumCheckoutError({ cause: result.error });
  }
  return null;
}

/** Stripe の Customer Portal へ移る。解約やカードの変更はそこで行う。 */
export async function openBillingPortal(): Promise<BillingPortalError | null> {
  const result = await authClient.subscription
    .billingPortal({ returnUrl: window.location.href })
    .catch((error: unknown) => new BillingPortalError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  if (result.error) {
    return new BillingPortalError({ cause: result.error });
  }
  return null;
}
