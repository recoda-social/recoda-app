import { posts, songs, subscriptions, users } from "db";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import type { Database } from "../../../src/lib/db.ts";
import {
  consumeBlindOpen,
  getBlindQuota,
  getGuestBlindQuota,
  getJstDayWindow,
} from "../../../src/posts/usecases/blind-quota.ts";
import { createTestDb } from "../../helpers/db.ts";

let db: Database;
// 2026-12-16 12:00:00 JST (= 2026-12-16 03:00:00 UTC)
const day1Now = new Date("2026-12-16T03:00:00Z");
// 2026-12-17 00:05:00 JST (= 2026-12-16 15:05:00 UTC)
const day2Now = new Date("2026-12-16T15:05:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "author", name: "投稿者", email: "a@example.com", publicId: "author000001" },
    { id: "viewer", name: "閲覧者", email: "b@example.com", publicId: "viewer000001" },
  ]);
  await db.insert(songs).values({
    isrc: "JPAA00000001",
    appleSongId: "1",
    title: "曲",
    fetchedAt: day1Now,
  });
  await db.insert(posts).values([
    {
      id: "post1",
      userId: "author",
      songIsrc: "JPAA00000001",
      content: "1枚目の感想",
      createdAt: day1Now,
      updatedAt: day1Now,
    },
    {
      id: "post2",
      userId: "author",
      songIsrc: "JPAA00000001",
      content: "2枚目の感想",
      createdAt: day1Now,
      updatedAt: day1Now,
    },
    {
      id: "post3",
      userId: "author",
      songIsrc: "JPAA00000001",
      content: "3枚目の感想",
      createdAt: day1Now,
      updatedAt: day1Now,
    },
  ]);
});

describe("getJstDayWindow", () => {
  test("JST の 0 時（UTC 15 時）で日付キーが切り替わる", () => {
    expect(getJstDayWindow(new Date("2026-12-16T14:59:59Z")).dayKey).toBe("2026-12-16");
    expect(getJstDayWindow(new Date("2026-12-16T15:00:00Z")).dayKey).toBe("2026-12-17");
  });
});

describe("getGuestBlindQuota", () => {
  test("未ログイン向けの初期残数 1 を返す", () => {
    expect(getGuestBlindQuota()).toEqual({
      authenticated: false,
      dailyBase: 1,
      bonusPerPost: 3,
      postsToday: 0,
      premium: false,
      premiumBonus: 0,
      totalLimit: 1,
      usedToday: 0,
      remaining: 1,
    });
  });
});

describe("getBlindQuota / consumeBlindOpen", () => {
  test("ログインユーザーは 1 日 1 回開封でき、2 枚目は拒否され、同じ CD の再開封は消費しない", async () => {
    const initial = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(initial).toEqual({
      authenticated: true,
      dailyBase: 1,
      bonusPerPost: 3,
      postsToday: 0,
      premium: false,
      premiumBonus: 0,
      totalLimit: 1,
      usedToday: 0,
      remaining: 1,
    });

    const first = await consumeBlindOpen({ db, userId: "viewer", postId: "post1", now: day1Now });
    expect(first).toMatchObject({
      allowed: true,
      alreadyOpened: false,
      quota: { usedToday: 1, remaining: 0 },
    });

    // 同じ CD の再開封は残数を消費せず許可される
    const reopen = await consumeBlindOpen({ db, userId: "viewer", postId: "post1", now: day1Now });
    expect(reopen).toMatchObject({
      allowed: true,
      alreadyOpened: true,
      quota: { usedToday: 1, remaining: 0 },
    });

    // 別の CD は残数 0 のため拒否される
    const second = await consumeBlindOpen({ db, userId: "viewer", postId: "post2", now: day1Now });
    expect(second).toMatchObject({
      allowed: false,
      alreadyOpened: false,
      quota: { usedToday: 1, remaining: 0 },
    });
  });

  test("感想を投稿すると当日の開封回数が 3 回追加される（削除済み投稿は加算しない）", async () => {
    await consumeBlindOpen({ db, userId: "viewer", postId: "post1", now: day1Now });

    await db.insert(posts).values([
      {
        id: "viewer-post-1",
        userId: "viewer",
        songIsrc: "JPAA00000001",
        content: "自分の感想",
        createdAt: day1Now,
        updatedAt: day1Now,
      },
      {
        id: "viewer-post-deleted",
        userId: "viewer",
        songIsrc: "JPAA00000001",
        content: "削除した感想",
        createdAt: day1Now,
        updatedAt: day1Now,
        deletedAt: day1Now,
      },
    ]);

    const afterPost = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(afterPost).toMatchObject({
      postsToday: 1,
      totalLimit: 4,
      usedToday: 1,
      remaining: 3,
    });

    const second = await consumeBlindOpen({ db, userId: "viewer", postId: "post2", now: day1Now });
    expect(second).toMatchObject({
      allowed: true,
      alreadyOpened: false,
      quota: { usedToday: 2, remaining: 2 },
    });
  });

  test("JST で日付が変わると当日枠がリセットされて再び 1 回開封できる", async () => {
    await consumeBlindOpen({ db, userId: "viewer", postId: "post1", now: day1Now });

    const nextDay = await getBlindQuota({ db, userId: "viewer", now: day2Now });
    expect(nextDay).toMatchObject({
      postsToday: 0,
      premium: false,
      premiumBonus: 0,
      totalLimit: 1,
      usedToday: 0,
      remaining: 1,
    });

    const openNextDay = await consumeBlindOpen({
      db,
      userId: "viewer",
      postId: "post3",
      now: day2Now,
    });
    expect(openNextDay).toMatchObject({
      allowed: true,
      alreadyOpened: false,
      quota: { usedToday: 1, remaining: 0 },
    });
  });

  test("月額プランを契約中なら当日の開封回数が 5 回追加され、支払いが失敗した契約や解約後は加算しない", async () => {
    await db.insert(subscriptions).values({
      id: "sub1",
      plan: "premium",
      referenceId: "viewer",
      stripeSubscriptionId: "sub_test_1",
      status: "active",
    });
    const active = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(active).toMatchObject({ premium: true, premiumBonus: 5, totalLimit: 6, remaining: 6 });

    await db.update(subscriptions).set({ status: "past_due" });
    const pastDue = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(pastDue).toMatchObject({ premium: false, premiumBonus: 0, totalLimit: 1 });

    await db.update(subscriptions).set({ status: "canceled" });
    const canceled = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(canceled).toMatchObject({ premium: false, totalLimit: 1 });
  });

  test("月額プランと感想のボーナスは足し合わせる", async () => {
    await db.insert(subscriptions).values({
      id: "sub1",
      plan: "premium",
      referenceId: "viewer",
      status: "trialing",
    });
    await db.insert(posts).values({
      id: "viewer-post-1",
      userId: "viewer",
      songIsrc: "JPAA00000001",
      content: "自分の感想",
      createdAt: day1Now,
      updatedAt: day1Now,
    });
    const quota = await getBlindQuota({ db, userId: "viewer", now: day1Now });
    expect(quota).toMatchObject({ postsToday: 1, premiumBonus: 5, totalLimit: 9 });
  });
});
