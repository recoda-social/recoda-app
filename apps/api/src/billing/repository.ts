import { iapSubscriptions, revenuecatWebhookEvents, subscriptions } from "db";
import { and, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import type { Database } from "../lib/db.ts";
import { IapWebhookError, SubscriptionQueryError } from "./errors.ts";
import {
  ACTIVE_IAP_STATUSES,
  ACTIVE_SUBSCRIPTION_STATUSES,
  CANCELABLE_SUBSCRIPTION_STATUSES,
  PREMIUM_PLAN,
} from "./plans.ts";
import type { IapStore, IapSubscriptionStatus, SubscriptionSource } from "./plans.ts";

export type SubscriptionStatusView = {
  active: boolean;
  source: SubscriptionSource;
  expiresAt: string | null;
};

/**
 * ユーザーの月額プランの契約状態と契約ソース（Stripe / App Store / Google Play）を返す。
 * Stripe と IAP の両方を確認し、二重課金防止と UI 案内（Web 契約中・ストア管理案内）に使う。
 */
export async function getSubscriptionStatus({
  db,
  userId,
  now = new Date(),
}: {
  db: Database;
  userId: string;
  now?: Date;
}): Promise<SubscriptionStatusView | SubscriptionQueryError> {
  const stripeRow = await db
    .select({
      id: subscriptions.id,
      periodEnd: subscriptions.periodEnd,
    })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.referenceId, userId),
        eq(subscriptions.plan, PREMIUM_PLAN),
        inArray(subscriptions.status, ACTIVE_SUBSCRIPTION_STATUSES),
      ),
    )
    .limit(1)
    .then((rows) => rows[0] ?? null)
    .catch((error: unknown) => new SubscriptionQueryError({ cause: error }));

  if (stripeRow instanceof Error) {
    return stripeRow;
  }
  if (stripeRow) {
    return {
      active: true,
      source: "stripe",
      expiresAt: stripeRow.periodEnd ? stripeRow.periodEnd.toISOString() : null,
    };
  }

  const iapRow = await db
    .select({
      id: iapSubscriptions.id,
      store: iapSubscriptions.store,
      expiresAt: iapSubscriptions.expiresAt,
    })
    .from(iapSubscriptions)
    .where(
      and(
        eq(iapSubscriptions.userId, userId),
        inArray(iapSubscriptions.status, [...ACTIVE_IAP_STATUSES]),
        or(isNull(iapSubscriptions.expiresAt), gt(iapSubscriptions.expiresAt, now)),
      ),
    )
    .limit(1)
    .then((rows) => rows[0] ?? null)
    .catch((error: unknown) => new SubscriptionQueryError({ cause: error }));

  if (iapRow instanceof Error) {
    return iapRow;
  }
  if (iapRow) {
    const source: IapStore = iapRow.store === "play_store" ? "play_store" : "app_store";
    return {
      active: true,
      source,
      expiresAt: iapRow.expiresAt ? iapRow.expiresAt.toISOString() : null,
    };
  }

  return { active: false, source: null, expiresAt: null };
}

/** ユーザーが月額プランを契約中か。Stripe の subscriptions または IAP の iapSubscriptions が有効なら true。 */
export async function hasActivePremium({
  db,
  userId,
  now = new Date(),
}: {
  db: Database;
  userId: string;
  now?: Date;
}): Promise<boolean | SubscriptionQueryError> {
  const status = await getSubscriptionStatus({ db, userId, now });
  if (status instanceof Error) {
    return status;
  }
  return status.active;
}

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

export type UpsertIapSubscriptionInput = {
  eventId: string;
  userId: string;
  store: IapStore;
  productId: string;
  entitlementId: string;
  status: IapSubscriptionStatus;
  expiresAt: Date | null;
  originalTransactionId: string;
};

/**
 * RevenueCat Webhook イベントを eventId で冪等処理し、iapSubscriptions を upsert する。
 * 同じ eventId が再送された場合は duplicate: true を返してスキップする。
 */
export async function syncIapSubscriptionEvent({
  db,
  input,
}: {
  db: Database;
  input: UpsertIapSubscriptionInput;
}): Promise<{ duplicate: boolean } | IapWebhookError> {
  const inserted = await db
    .insert(revenuecatWebhookEvents)
    .values({ eventId: input.eventId })
    .onConflictDoNothing({ target: revenuecatWebhookEvents.eventId })
    .returning({ eventId: revenuecatWebhookEvents.eventId })
    .catch((error: unknown) => new IapWebhookError({ cause: error }));

  if (inserted instanceof Error) {
    return inserted;
  }
  if (inserted.length === 0) {
    return { duplicate: true };
  }

  const now = new Date();
  const upserted = await db
    .insert(iapSubscriptions)
    .values({
      id: crypto.randomUUID(),
      userId: input.userId,
      store: input.store,
      productId: input.productId,
      entitlementId: input.entitlementId,
      status: input.status,
      expiresAt: input.expiresAt,
      originalTransactionId: input.originalTransactionId,
      lastEventId: input.eventId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: iapSubscriptions.originalTransactionId,
      set: {
        userId: input.userId,
        store: input.store,
        productId: input.productId,
        entitlementId: input.entitlementId,
        status: input.status,
        expiresAt: input.expiresAt,
        lastEventId: input.eventId,
        updatedAt: now,
      },
    })
    .catch((error: unknown) => new IapWebhookError({ cause: error }));

  if (upserted instanceof Error) {
    return upserted;
  }
  return { duplicate: false };
}

/**
 * RevenueCat の app_user_id（モバイルが logIn に渡す公開 ID）を内部 ID に引き直す。
 * 匿名の ID（$RCAnonymousID:...）や退会済みのユーザーは null を返す。
 */
export const findUserIdForAppUserId = ({ db, appUserId }: { db: Database; appUserId: string }) =>
  db.query.users
    .findFirst({
      where: { publicId: appUserId, deletedAt: { isNull: true } },
      columns: { id: true },
    })
    .then((user) => user?.id ?? null)
    .catch((error: unknown) => new IapWebhookError({ cause: error }));
