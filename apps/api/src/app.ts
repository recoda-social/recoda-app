import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { createActingProfileMiddleware } from "./admin/acting-profile.ts";
import { createAdminRoutes } from "./admin/routes.ts";
import { createSessionMiddleware } from "./auth/session.ts";
import type { SessionEnv, SessionLookup } from "./auth/session.ts";
import type { DraftAssistRuntime } from "./draft-assist/runtime.ts";
import { createDraftAssistRoutes } from "./draft-assist/routes.ts";
import type { EmbeddingRuntime } from "./embeddings/runtime.ts";
import type { AppleMusicClient } from "./lib/apple-music/client.ts";
import type { Database } from "./lib/db.ts";
import { INTERNAL_ERROR } from "./lib/http.ts";
import { logError, logInfo } from "./lib/log.ts";
import { createRateLimit } from "./lib/rate-limit/middleware.ts";
import type { RateLimits } from "./lib/rate-limit/middleware.ts";
import { createListeningLogsRoutes } from "./listening-logs/routes.ts";
import { purgeExpired } from "./maintenance/usecases/purge-expired.ts";
import { createPostsRoutes } from "./posts/routes.ts";
import type { LocalSimilarPort } from "./posts/routes.ts";
import { createReportsRoutes } from "./reports/routes.ts";
import { createMusicRoutes } from "./songs/routes.ts";
import { createUsersRoutes } from "./users/routes.ts";

export type ApiDeps = {
  db: Database;
  auth: {
    handler: (request: Request) => Promise<Response> | Response;
    getSession: SessionLookup;
  };
  rateLimits: RateLimits;
  appleMusic: AppleMusicClient;
  embeddings: Pick<EmbeddingRuntime, "loadEmbedding" | "embedNewPost">;
  draftAssist: DraftAssistRuntime;
  localSimilar: LocalSimilarPort;
};

/**
 * 機能ごとのルートと認証ミドルウェアを組み立てる純粋な Hono アプリファクトリ。
 * Cloudflare Workers のバインディングやモジュールのシングルトンには依存しない。
 */
export function createApp(deps: ApiDeps) {
  const rateLimit = createRateLimit(deps.rateLimits);

  return (
    new Hono<SessionEnv>()
      .onError((err, c) => {
        if (err instanceof HTTPException && err.status === 400) {
          return c.json({ error: "入力が正しくありません" }, 400);
        }
        logError(err);
        return c.json({ error: INTERNAL_ERROR }, 500);
      })
      .notFound((c) => c.json({ error: "見つかりませんでした" }, 404))
      // Better Auth の初期値のパス。Google ログインの開始・コールバック・ログアウトなどを扱う。
      // 公式の Hono 連携ガイドに従い、すべてのメソッドを渡す（メソッドの検証は Better Auth が行う）。
      // 下の sessionMiddleware より前に置くので、/api/auth/* ではセッションを二重に読まない。
      .all("/api/auth/*", (c) => deps.auth.handler(c.req.raw))
      .use("/api/*", createSessionMiddleware({ getSession: deps.auth.getSession }))
      // 管理者が代理のプロフィールに切り替えていれば、この後の c.var.user をそのプロフィールにする（ADR 0029）。
      .use("/api/*", createActingProfileMiddleware({ db: deps.db }))
      .route(
        "/api",
        createUsersRoutes({
          db: deps.db,
          fetchSong: deps.appleMusic.fetchSong,
          fetchArtist: deps.appleMusic.fetchArtist,
          rateLimit,
        }),
      )
      .route(
        "/api/music",
        createMusicRoutes({ getDeveloperToken: deps.appleMusic.getDeveloperToken }),
      )
      .route(
        "/api/posts",
        createPostsRoutes({
          db: deps.db,
          fetchSong: deps.appleMusic.fetchSong,
          rateLimit,
          loadEmbedding: deps.embeddings.loadEmbedding,
          embedNewPost: deps.embeddings.embedNewPost,
          localSimilar: deps.localSimilar,
        }),
      )
      .route(
        "/api/listening-logs",
        createListeningLogsRoutes({
          db: deps.db,
          fetchSong: deps.appleMusic.fetchSong,
          rateLimit,
        }),
      )
      .route("/api/reports", createReportsRoutes({ db: deps.db, rateLimit }))
      .route("/api/admin", createAdminRoutes({ db: deps.db }))
      .route(
        "/api/draft-assist",
        createDraftAssistRoutes({
          getDecisionAdapter: deps.draftAssist.getDecisionAdapter,
          rateLimits: deps.rateLimits,
        }),
      )
  );
}

export type AppType = ReturnType<typeof createApp>;

/** Cron トリガーから呼ばれ、保存期間を過ぎた行を物理削除するハンドラーを作る。 */
export function createScheduledHandler({ db }: { db: Database }) {
  return async (scheduledTime: number) => {
    const purged = await purgeExpired({ db, now: new Date(scheduledTime) });
    if (purged instanceof Error) {
      logError(purged);
      return;
    }
    logInfo("期限を過ぎた行を物理削除しました", purged);
  };
}
