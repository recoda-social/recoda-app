import { blindOpens, posts } from "db";
import { and, count, eq, gte, isNull, lt } from "drizzle-orm";
import { PREMIUM_BONUS_OPENS } from "../../billing/plans.ts";
import { hasActivePremium } from "../../billing/repository.ts";
import type { Database } from "../../lib/db.ts";
import type { SubscriptionQueryError } from "../../billing/errors.ts";
import { PostInsertError, PostQueryError } from "../errors.ts";

const DAILY_BASE_OPENS = 1;
const BONUS_OPENS_PER_POST = 3;

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** JST（UTC+9）における日付キー（YYYY-MM-DD）とその日の UTC 開始・終了時刻を返す。 */
export function getJstDayWindow(now: Date = new Date()) {
  const jstMs = now.getTime() + JST_OFFSET_MS;
  const jstDate = new Date(jstMs);
  const year = jstDate.getUTCFullYear();
  const month = String(jstDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jstDate.getUTCDate()).padStart(2, "0");
  const dayKey = `${year}-${month}-${day}`;
  const dayStartUtcMs = Date.UTC(year, jstDate.getUTCMonth(), jstDate.getUTCDate()) - JST_OFFSET_MS;
  return {
    dayKey,
    dayStart: new Date(dayStartUtcMs),
    dayEnd: new Date(dayStartUtcMs + DAY_MS),
  };
}

export type BlindQuota = {
  authenticated: boolean;
  dailyBase: number;
  bonusPerPost: number;
  postsToday: number;
  /** 月額プランを契約中か（ADR 0030）。 */
  premium: boolean;
  /** 月額プランで加わる回数。契約していなければ 0。 */
  premiumBonus: number;
  totalLimit: number;
  usedToday: number;
  remaining: number;
};

/** 未ログインユーザー向けの初期クォータ情報（クライアント側で 1 回のみ開封可能）。 */
export function getGuestBlindQuota(): BlindQuota {
  return {
    authenticated: false,
    dailyBase: DAILY_BASE_OPENS,
    bonusPerPost: BONUS_OPENS_PER_POST,
    postsToday: 0,
    premium: false,
    premiumBonus: 0,
    totalLimit: DAILY_BASE_OPENS,
    usedToday: 0,
    remaining: DAILY_BASE_OPENS,
  };
}

/** ログインユーザーの当日（JST）のブラインド CD 開封残数を算出する。 */
export async function getBlindQuota({
  db,
  userId,
  now = new Date(),
}: {
  db: Database;
  userId: string;
  now?: Date;
}): Promise<PostQueryError | SubscriptionQueryError | BlindQuota> {
  const { dayKey, dayStart, dayEnd } = getJstDayWindow(now);

  const [openedRows, postRows, premium] = await Promise.all([
    db
      .select({ value: count() })
      .from(blindOpens)
      .where(and(eq(blindOpens.userId, userId), eq(blindOpens.openedOn, dayKey)))
      .catch((error: unknown) => new PostQueryError({ cause: error })),
    db
      .select({ value: count() })
      .from(posts)
      .where(
        and(
          eq(posts.userId, userId),
          isNull(posts.deletedAt),
          gte(posts.createdAt, dayStart),
          lt(posts.createdAt, dayEnd),
        ),
      )
      .catch((error: unknown) => new PostQueryError({ cause: error })),
    hasActivePremium({ db, userId }),
  ]);

  if (openedRows instanceof Error) {
    return openedRows;
  }
  if (postRows instanceof Error) {
    return postRows;
  }
  if (premium instanceof Error) {
    return premium;
  }

  const usedToday = openedRows[0]?.value ?? 0;
  const postsToday = postRows[0]?.value ?? 0;
  const premiumBonus = premium ? PREMIUM_BONUS_OPENS : 0;
  const totalLimit = DAILY_BASE_OPENS + premiumBonus + postsToday * BONUS_OPENS_PER_POST;
  const remaining = Math.max(0, totalLimit - usedToday);

  return {
    authenticated: true,
    dailyBase: DAILY_BASE_OPENS,
    bonusPerPost: BONUS_OPENS_PER_POST,
    postsToday,
    premium,
    premiumBonus,
    totalLimit,
    usedToday,
    remaining,
  };
}

/**
 * ログインユーザーがブラインド CD を 1 枚開封する。
 * すでに開封済みの投稿なら残数を消費せずに許可し、未読なら当日残数が 1 以上ある場合のみ記録して許可する。
 */
export async function consumeBlindOpen({
  db,
  userId,
  postId,
  now = new Date(),
}: {
  db: Database;
  userId: string;
  postId: string;
  now?: Date;
}): Promise<
  | PostQueryError
  | PostInsertError
  | SubscriptionQueryError
  | { allowed: boolean; alreadyOpened: boolean; quota: BlindQuota }
> {
  const existing = await db
    .select({ postId: blindOpens.postId })
    .from(blindOpens)
    .where(and(eq(blindOpens.userId, userId), eq(blindOpens.postId, postId)))
    .limit(1)
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (existing instanceof Error) {
    return existing;
  }

  const quota = await getBlindQuota({ db, userId, now });
  if (quota instanceof Error) {
    return quota;
  }

  if (existing.length > 0) {
    return { allowed: true, alreadyOpened: true, quota };
  }

  if (quota.remaining <= 0) {
    return { allowed: false, alreadyOpened: false, quota };
  }

  const { dayKey } = getJstDayWindow(now);
  const inserted = await db
    .insert(blindOpens)
    .values({ userId, postId, openedOn: dayKey })
    .onConflictDoNothing()
    .catch((error: unknown) => new PostInsertError({ cause: error }));
  if (inserted instanceof Error) {
    return inserted;
  }

  const updated = await getBlindQuota({ db, userId, now });
  if (updated instanceof Error) {
    return updated;
  }
  return { allowed: true, alreadyOpened: false, quota: updated };
}
