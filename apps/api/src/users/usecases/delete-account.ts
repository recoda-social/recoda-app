import { cancelSubscriptionsOfUser } from "../../billing/usecases/cancel-subscriptions.ts";
import type { CancelStripeSubscription } from "../../billing/usecases/cancel-subscriptions.ts";
import type { Database } from "../../lib/db.ts";
import { softDeleteUser } from "../repository.ts";

/**
 * ログイン中のユーザーを退会させる。月額プランをすぐに解約してから、表示名・自己紹介・お気に入り・
 * ログイン連携・いいねを即座に消し、投稿をすべての画面から消す。行は 90 日後にバッチが物理削除する。
 */
export async function deleteAccount({
  db,
  cancelStripeSubscription,
  userId,
}: {
  db: Database;
  cancelStripeSubscription: CancelStripeSubscription | null;
  userId: string;
}) {
  const canceled = await cancelSubscriptionsOfUser({ db, cancelStripeSubscription, userId });
  if (canceled instanceof Error) {
    return canceled;
  }
  return softDeleteUser({ db, userId });
}
