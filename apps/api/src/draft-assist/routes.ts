import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import { logError, logInfo, logWarning } from "../lib/log.ts";
import { checkRateLimit } from "../lib/rate-limit/middleware.ts";
import type { RateLimits } from "../lib/rate-limit/middleware.ts";
import { CLEF_FLASH_MODEL_VERSION } from "./adapter.ts";
import type { DraftAssistRuntime } from "./runtime.ts";
import { draftAssistEventInput, draftAssistInput } from "./schemas.ts";
import type { DraftAssistResponse } from "./types.ts";
import { evaluateDraft } from "./usecases/evaluate-draft.ts";

const silentResponse = (modelVersion: string): DraftAssistResponse => ({
  popupId: null,
  modelVersion,
});

export function createDraftAssistRoutes({
  getDecisionAdapter,
  rateLimits,
}: {
  getDecisionAdapter: DraftAssistRuntime["getDecisionAdapter"];
  rateLimits: RateLimits;
}) {
  return new Hono<SessionEnv>()
    .onError((err, c) => {
      if (!(err instanceof HTTPException && err.status === 400)) {
        logError(err);
      }
      if (c.req.path.endsWith("/events")) {
        return c.body(null, 204);
      }
      return c.json(silentResponse(CLEF_FLASH_MODEL_VERSION), 200);
    })
    .post(
      "/",
      requireAuth,
      zValidator("json", draftAssistInput, (result, c) => {
        if (!result.success) {
          return c.json(silentResponse(CLEF_FLASH_MODEL_VERSION), 200);
        }
      }),
      async (c) => {
        const adapter = getDecisionAdapter();
        if (adapter instanceof Error) {
          logWarning(adapter.message, adapter);
          return c.json(silentResponse(CLEF_FLASH_MODEL_VERSION), 200);
        }

        // レート制限超過時は HTTP 200 で popupId: null を返し、投稿体験を止めない（フェイルオープン原則）。
        const allowed = await checkRateLimit({
          rateLimits,
          limiter: "DRAFT_ASSIST_RATE_LIMIT",
          key: c.get("user").id,
        });
        if (!allowed) {
          return c.json(silentResponse(adapter.modelVersion), 200);
        }

        const response = await evaluateDraft({
          adapter,
          input: c.req.valid("json"),
        });
        return c.json(response, 200);
      },
    )
    .post(
      "/events",
      requireAuth,
      zValidator("json", draftAssistEventInput, (result, c) => {
        if (!result.success) {
          return c.body(null, 204);
        }
      }),
      (c) => {
        logInfo(
          JSON.stringify({
            category: "draft_assist_behavior",
            ...c.req.valid("json"),
          }),
        );
        return c.body(null, 204);
      },
    );
}
