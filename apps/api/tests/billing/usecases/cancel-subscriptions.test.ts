import { subscriptions, users } from "db";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { SubscriptionCancelError } from "../../../src/billing/errors.ts";
import { cancelSubscriptionsOfUser } from "../../../src/billing/usecases/cancel-subscriptions.ts";
import type { Database } from "../../../src/lib/db.ts";
import { createTestDb } from "../../helpers/db.ts";

let db: Database;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "leaver", name: "退会者", email: "a@example.com", publicId: "leaver000001" },
    { id: "other", name: "他人", email: "b@example.com", publicId: "other0000001" },
  ]);
  await db.insert(subscriptions).values([
    {
      id: "s1",
      plan: "premium",
      referenceId: "leaver",
      stripeSubscriptionId: "sub_active",
      status: "active",
    },
    {
      id: "s2",
      plan: "premium",
      referenceId: "leaver",
      stripeSubscriptionId: "sub_due",
      status: "past_due",
    },
    {
      id: "s3",
      plan: "premium",
      referenceId: "leaver",
      stripeSubscriptionId: "sub_done",
      status: "canceled",
    },
    {
      id: "s4",
      plan: "premium",
      referenceId: "other",
      stripeSubscriptionId: "sub_other",
      status: "active",
    },
  ]);
});

describe("cancelSubscriptionsOfUser", () => {
  test("本人の、請求が続きうる契約だけを解約する", async () => {
    const canceled: Array<string> = [];
    const result = await cancelSubscriptionsOfUser({
      db,
      userId: "leaver",
      cancelStripeSubscription: async (id) => {
        canceled.push(id);
      },
    });
    expect(result).toBeNull();
    expect(canceled.toSorted()).toEqual(["sub_active", "sub_due"]);
  });

  test("Stripe の解約に失敗したら、エラーを値として返す", async () => {
    const result = await cancelSubscriptionsOfUser({
      db,
      userId: "leaver",
      cancelStripeSubscription: async () => {
        await Promise.reject(new Error("stripe is down"));
      },
    });
    expect(result).toBeInstanceOf(SubscriptionCancelError);
  });

  test("Stripe の鍵の無い環境では何もしない", async () => {
    const result = await cancelSubscriptionsOfUser({
      db,
      userId: "leaver",
      cancelStripeSubscription: null,
    });
    expect(result).toBeNull();
  });
});
