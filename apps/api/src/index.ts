import { env } from "cloudflare:workers";
import { createApp, createScheduledHandler } from "./app.ts";
import { auth } from "./auth/auth.ts";
import { cancelStripeSubscription } from "./billing/stripe.ts";
import type { RunAiFn } from "./draft-assist/adapter.ts";
import { createDraftAssistRuntime } from "./draft-assist/runtime.ts";
import { createEmbeddingRuntime } from "./embeddings/runtime.ts";
import { createAppleMusicClient } from "./lib/apple-music/client.ts";
import { getDeveloperToken } from "./lib/apple-music/token.ts";
import { db } from "./lib/db.ts";
import {
  isLocalSimilarSimulationEnabled,
  simulateLocalSimilarPosts,
} from "./posts/local-similar.ts";

// Workers AI の型定義に未登録のモデル（@cf/cloudflare/clef-flash 等）を呼ぶためのブリッジ。
function runCustomAiModel(ai: typeof env.AI): RunAiFn {
  const raw: unknown = ai;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return (model, payload) => (raw as { run: RunAiFn }).run(model, payload);
}

// 機能ごとのルート・ランタイムをここで 1 回だけ組み立て、同じ isolate のリクエストで使い回す（ADR 0003 / 0011）。
const app = createApp({
  db,
  auth: {
    handler: (request) => auth.handler(request),
    getSession: ({ headers }) => auth.api.getSession({ headers }),
  },
  rateLimits: {
    WRITE_RATE_LIMIT: env.WRITE_RATE_LIMIT,
    LIKE_RATE_LIMIT: env.LIKE_RATE_LIMIT,
    READ_RATE_LIMIT: env.READ_RATE_LIMIT,
    DRAFT_ASSIST_RATE_LIMIT: env.DRAFT_ASSIST_RATE_LIMIT,
  },
  appleMusic: createAppleMusicClient({ getDeveloperToken }),
  embeddings: createEmbeddingRuntime({
    db,
    runAi: (model, payload) => env.AI.run(model, payload),
    xStore: env.X_STORE,
  }),
  draftAssist: createDraftAssistRuntime({
    env: process.env,
    runAi: runCustomAiModel(env.AI),
  }),
  localSimilar: {
    enabled: isLocalSimilarSimulationEnabled,
    simulate: simulateLocalSimilarPosts,
  },
  assets: env.ASSETS,
  cancelStripeSubscription,
});

const runScheduled = createScheduledHandler({ db });

export default {
  fetch: app.fetch,
  // Cron トリガー（cloudflare.config.ts）から 1 日 1 回呼ばれ、保存期間を過ぎた行を物理削除する。
  scheduled: (controller) => runScheduled(controller.scheduledTime),
} satisfies ExportedHandler;
