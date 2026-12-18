import type { Database } from "../../lib/db.ts";
import { SubscriptionCancelError } from "../errors.ts";
import { listCancelableSubscriptionIds } from "../repository.ts";

/** Stripe のサブスクリプションをすぐに解約する。失敗したら例外を投げる（Stripe の SDK の作法）。 */
export type CancelStripeSubscription = (stripeSubscriptionId: string) => Promise<void>;

/**
 * ユーザーの月額プランを、すべてすぐに解約する。退会の前に呼ぶ。
 * 退会した後も請求が続くことを防ぐため、解約に失敗したら退会させない。
 * subscriptions の行は、Stripe の Webhook（customer.subscription.deleted）が更新する。
 */
export async function cancelSubscriptionsOfUser({
  db,
  cancelStripeSubscription,
  userId,
}: {
  db: Database;
  /** Stripe の鍵の無い環境（ローカル）では null。契約を作れないので、解約するものも無い。 */
  cancelStripeSubscription: CancelStripeSubscription | null;
  userId: string;
}) {
  if (!cancelStripeSubscription) {
    return null;
  }
  const ids = await listCancelableSubscriptionIds({ db, userId });
  if (ids instanceof Error) {
    return ids;
  }
  for (const stripeSubscriptionId of ids) {
    const canceled = await cancelStripeSubscription(stripeSubscriptionId).catch(
      (error: unknown) => new SubscriptionCancelError({ stripeSubscriptionId, cause: error }),
    );
    if (canceled instanceof Error) {
      return canceled;
    }
  }
  return null;
}
