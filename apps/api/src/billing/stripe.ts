import Stripe from "stripe";
import type { CancelStripeSubscription } from "./usecases/cancel-subscriptions.ts";

const secretKey = process.env.STRIPE_SECRET_KEY;

// STRIPE_SECRET_KEY を設定した環境（本番と Preview）だけで月額プランを有効にする。ローカルでは鍵が無くても動かす。
// Workers では、stripe パッケージの workerd 向けのビルドが選ばれ、fetch で Stripe の API を呼ぶ。
// 初期化をリクエストごとに繰り返さないよう、モジュールの最上位で 1 回だけ作る。
export const stripeClient: Stripe | null = secretKey ? new Stripe(secretKey) : null;

/** 退会時に、Stripe のサブスクリプションをすぐに解約する。鍵の無い環境では null。 */
export const cancelStripeSubscription: CancelStripeSubscription | null = stripeClient
  ? createCanceler(stripeClient)
  : null;

function createCanceler(client: Stripe): CancelStripeSubscription {
  return async (stripeSubscriptionId) => {
    await client.subscriptions.cancel(stripeSubscriptionId);
  };
}
