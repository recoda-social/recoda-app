import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import type { Database } from "../lib/db.ts";
import { INTERNAL_ERROR } from "../lib/http.ts";
import { logError } from "../lib/log.ts";
import { RECODA_PRO_ENTITLEMENT } from "./plans.ts";
import type { IapStore, IapSubscriptionStatus } from "./plans.ts";
import {
  findUserIdForAppUserId,
  getSubscriptionStatus,
  syncIapSubscriptionEvent,
} from "./repository.ts";

const revenueCatEventSchema = z.object({
  event: z.object({
    id: z.string().min(1),
    type: z.string().min(1),
    app_user_id: z.string().min(1),
    store: z.string().optional(),
    product_id: z.string().optional(),
    entitlement_ids: z.array(z.string()).nullable().optional(),
    expiration_at_ms: z.number().nullable().optional(),
    original_transaction_id: z.string().optional(),
    transaction_id: z.string().optional(),
  }),
});

function mapStore(raw: string | undefined): IapStore {
  if (raw === "PLAY_STORE") {
    return "play_store";
  }
  return "app_store";
}

function mapEventTypeToStatus(type: string): IapSubscriptionStatus | null {
  switch (type) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "UNCANCELLATION":
    case "PRODUCT_CHANGE":
      return "active";
    case "BILLING_ISSUE":
      return "grace_period";
    case "CANCELLATION":
      return "active";
    case "EXPIRATION":
      return "expired";
    case "SUBSCRIPTION_PAUSED":
      return "billing_retry";
    case "REFUND":
    case "REVOKE":
      return "revoked";
    default:
      return null;
  }
}

function isAuthorizedWebhook(header: string | undefined, expectedSecret: string): boolean {
  if (!header || !expectedSecret) {
    return false;
  }
  const normalized = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : header;
  if (normalized.length !== expectedSecret.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    diff |= normalized.charCodeAt(i) ^ expectedSecret.charCodeAt(i);
  }
  return diff === 0;
}

/** 認証済みクライアント向けに契約ソース（Stripe / IAP）を返すルート。 */
export function createBillingRoutes({ db }: { db: Database }) {
  return new Hono<SessionEnv>().get("/status", requireAuth, async (c) => {
    const status = await getSubscriptionStatus({ db, userId: c.var.user.id });
    if (status instanceof Error) {
      logError(status);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    return c.json(status);
  });
}

/**
 * RevenueCat Webhook 受信ルート。
 * セッションミドルウェアの前にマウントし、Authorization ヘッダーで検証する。
 */
export function createRevenueCatWebhookRoutes({
  db,
  webhookSecret,
}: {
  db: Database;
  webhookSecret: string | null;
}) {
  return new Hono().post(
    "/revenuecat/webhook",
    zValidator("json", revenueCatEventSchema, (result, c) => {
      if (!result.success) {
        return c.json({ error: "入力が正しくありません" }, 400);
      }
    }),
    async (c) => {
      if (!webhookSecret) {
        return c.json({ error: "Webhook が設定されていません" }, 503);
      }
      if (!isAuthorizedWebhook(c.req.header("authorization"), webhookSecret)) {
        return c.json({ error: "認証に失敗しました" }, 401);
      }

      const { event } = c.req.valid("json");
      const status = mapEventTypeToStatus(event.type);
      if (!status) {
        return c.json({ ok: true, ignored: true });
      }

      const userId = await findUserIdForAppUserId({ db, appUserId: event.app_user_id });
      if (userId instanceof Error) {
        logError(userId);
        return c.json({ error: INTERNAL_ERROR }, 500);
      }
      // 知らないユーザー（匿名の ID など）のイベントは、再送させないよう 200 で読み捨てる。
      if (!userId) {
        return c.json({ ok: true, ignored: true });
      }

      const originalTransactionId =
        event.original_transaction_id ?? event.transaction_id ?? event.id;
      const entitlementId = event.entitlement_ids?.[0] ?? RECODA_PRO_ENTITLEMENT;
      const expiresAt =
        typeof event.expiration_at_ms === "number" ? new Date(event.expiration_at_ms) : null;

      const synced = await syncIapSubscriptionEvent({
        db,
        input: {
          eventId: event.id,
          userId,
          store: mapStore(event.store),
          productId: event.product_id ?? RECODA_PRO_ENTITLEMENT,
          entitlementId,
          status,
          expiresAt,
          originalTransactionId,
        },
      });
      if (synced instanceof Error) {
        logError(synced);
        return c.json({ error: INTERNAL_ERROR }, 500);
      }
      return c.json({ ok: true, duplicate: synced.duplicate });
    },
  );
}
