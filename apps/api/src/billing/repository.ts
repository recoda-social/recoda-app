import { subscriptions } from "db";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Database } from "../lib/db.ts";
import { SubscriptionQueryError } from "./errors.ts";
import {
  ACTIVE_SUBSCRIPTION_STATUSES,
  CANCELABLE_SUBSCRIPTION_STATUSES,
  PREMIUM_PLAN,
} from "./plans.ts";

/** ユーザーが月額プランを契約中か。Webhook で同期した subscriptions の行から判定する。 */
export const hasActivePremium = ({ db, userId }: { db: Database; userId: string }) =>
  db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.referenceId, userId),
        eq(subscriptions.plan, PREMIUM_PLAN),
        inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
      ),
    )
    .limit(1)
    .then((rows) => rows.length > 0)
    .catch((error: unknown) => new SubscriptionQueryError({ cause: error }));

/** 退会時に解約する、Stripe のサブスクリプションの ID を返す。 */
export const listCancelableSubscriptionIds = ({ db, userId }: { db: Database; userId: string }) =>
  db
    .select({ stripeSubscriptionId: subscriptions.stripeSubscriptionId })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.referenceId, userId),
        isNotNull(subscriptions.stripeSubscriptionId),
        inArray(subscriptions.status, CANCELABLE_SUBSCRIPTION_STATUSES),
      ),
    )
    .then((rows) =>
      rows.flatMap((row) => (row.stripeSubscriptionId ? [row.stripeSubscriptionId] : [])),
    )
    .catch((error: unknown) => new SubscriptionQueryError({ cause: error }));
