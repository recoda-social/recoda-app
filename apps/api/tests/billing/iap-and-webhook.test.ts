import { iapSubscriptions, subscriptions, users } from "db";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { getSubscriptionStatus, hasActivePremium } from "../../src/billing/repository.ts";
import { createRevenueCatWebhookRoutes } from "../../src/billing/routes.ts";
import { createWellKnownRoutes } from "../../src/well-known/routes.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

let db: Database;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(users).values([
    { id: "u-stripe", name: "Web契約", email: "stripe@example.com", publicId: "ustripe00001" },
    { id: "u-iap", name: "iOS契約", email: "iap@example.com", publicId: "uiap00000001" },
    { id: "u-free", name: "無料", email: "free@example.com", publicId: "ufree0000001" },
  ]);
});

describe("hasActivePremium & getSubscriptionStatus (Stripe OR IAP)", () => {
  test("Stripe 契約中は active=true, source='stripe' を返す", async () => {
    const periodEnd = new Date(Date.now() + 86_400_000);
    await db.insert(subscriptions).values({
      id: "sub-1",
      plan: "premium",
      referenceId: "u-stripe",
      stripeSubscriptionId: "sub_live_1",
      status: "active",
      periodEnd,
    });

    expect(await hasActivePremium({ db, userId: "u-stripe" })).toBe(true);
    expect(await getSubscriptionStatus({ db, userId: "u-stripe" })).toEqual({
      active: true,
      source: "stripe",
      expiresAt: periodEnd.toISOString(),
    });
  });

  test("有効期限内の IAP 契約中は active=true, source='app_store' を返す", async () => {
    const expiresAt = new Date(Date.now() + 86_400_000);
    await db.insert(iapSubscriptions).values({
      id: "iap-1",
      userId: "u-iap",
      store: "app_store",
      productId: "recoda_premium_monthly",
      entitlementId: "premium",
      status: "active",
      expiresAt,
      originalTransactionId: "tx-001",
    });

    expect(await hasActivePremium({ db, userId: "u-iap" })).toBe(true);
    expect(await getSubscriptionStatus({ db, userId: "u-iap" })).toEqual({
      active: true,
      source: "app_store",
      expiresAt: expiresAt.toISOString(),
    });
  });

  test("期限切れまたは失効した IAP 契約は active=false を返す", async () => {
    const past = new Date(Date.now() - 60_000);
    await db.insert(iapSubscriptions).values({
      id: "iap-expired",
      userId: "u-iap",
      store: "play_store",
      productId: "recoda_premium_monthly",
      entitlementId: "premium",
      status: "active",
      expiresAt: past,
      originalTransactionId: "tx-expired",
    });

    expect(await hasActivePremium({ db, userId: "u-iap" })).toBe(false);
    expect(await getSubscriptionStatus({ db, userId: "u-free" })).toEqual({
      active: false,
      source: null,
      expiresAt: null,
    });
  });
});

describe("RevenueCat Webhook ルート", () => {
  test("不正な Authorization ヘッダーを 401 で拒否する", async () => {
    const app = createRevenueCatWebhookRoutes({ db, webhookSecret: "secret-123" });
    const res = await app.request("/revenuecat/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer wrong" },
      body: JSON.stringify({
        event: { id: "evt-1", type: "INITIAL_PURCHASE", app_user_id: "uiap00000001" },
      }),
    });
    expect(res.status).toBe(401);
  });

  test("INITIAL_PURCHASE を反映し、同じ event.id の再送を冪等にスキップし、EXPIRATION で失効させる", async () => {
    const app = createRevenueCatWebhookRoutes({ db, webhookSecret: "secret-123" });
    const futureMs = Date.now() + 86_400_000 * 30;
    const purchasePayload = {
      event: {
        id: "evt-purchase-1",
        type: "INITIAL_PURCHASE",
        app_user_id: "uiap00000001",
        store: "APP_STORE",
        product_id: "monthly",
        entitlement_ids: ["recoda_pro"],
        expiration_at_ms: futureMs,
        original_transaction_id: "orig-tx-100",
      },
    };

    const res1 = await app.request("/revenuecat/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer secret-123" },
      body: JSON.stringify(purchasePayload),
    });
    expect(res1.status).toBe(200);
    expect(await res1.json()).toEqual({ ok: true, duplicate: false });
    expect(await hasActivePremium({ db, userId: "u-iap" })).toBe(true);

    // 同じ event.id の再送
    const res2 = await app.request("/revenuecat/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer secret-123" },
      body: JSON.stringify(purchasePayload),
    });
    expect(res2.status).toBe(200);
    expect(await res2.json()).toEqual({ ok: true, duplicate: true });

    // 期限切れイベント
    const res3 = await app.request("/revenuecat/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer secret-123" },
      body: JSON.stringify({
        event: {
          id: "evt-expire-1",
          type: "EXPIRATION",
          app_user_id: "uiap00000001",
          store: "APP_STORE",
          product_id: "monthly",
          entitlement_ids: ["recoda_pro"],
          expiration_at_ms: Date.now() - 1000,
          original_transaction_id: "orig-tx-100",
        },
      }),
    });
    expect(res3.status).toBe(200);
    expect(await hasActivePremium({ db, userId: "u-iap" })).toBe(false);
  });
});

describe("RevenueCat Webhook の app_user_id", () => {
  test("公開 ID に当たるユーザーがいない（匿名の ID など）イベントは 200 で読み捨てる", async () => {
    const app = createRevenueCatWebhookRoutes({ db, webhookSecret: "secret-123" });
    const res = await app.request("/revenuecat/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer secret-123" },
      body: JSON.stringify({
        event: {
          id: "evt-anon-1",
          type: "INITIAL_PURCHASE",
          app_user_id: "$RCAnonymousID:abc",
          entitlement_ids: ["recoda_pro"],
          original_transaction_id: "orig-tx-anon",
        },
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ignored: true });
  });
});

describe(".well-known ディープリンク配信", () => {
  test("AASA と assetlinks.json を返す", async () => {
    const app = createWellKnownRoutes({
      appleTeamId: "TEAM123456",
      androidSha256Fingerprints: ["AA:BB:CC"],
    });

    const aasaRes = await app.request("/apple-app-site-association");
    expect(aasaRes.status).toBe(200);
    expect(await aasaRes.json()).toMatchObject({
      applinks: {
        details: [
          {
            appIDs: ["TEAM123456.social.recoda.app"],
          },
        ],
      },
    });

    const assetRes = await app.request("/assetlinks.json");
    expect(assetRes.status).toBe(200);
    expect(await assetRes.json()).toMatchObject([
      {
        target: {
          package_name: "social.recoda.app",
          sha256_cert_fingerprints: ["AA:BB:CC"],
        },
      },
    ]);
  });
});
