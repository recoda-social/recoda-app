import { matchErrorPartial } from "errore";
import { Hono } from "hono";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import type { Database } from "../lib/db.ts";
import { validateInput } from "../lib/http.ts";
import { logError } from "../lib/log.ts";
import type { RateLimitFactory } from "../lib/rate-limit/middleware.ts";
import { createReportInput } from "./schemas.ts";
import { createReport } from "./usecases/create-report.ts";

export function createReportsRoutes({
  db,
  rateLimit,
}: {
  db: Database;
  rateLimit: RateLimitFactory;
}) {
  return (
    new Hono<SessionEnv>()
      // 投稿かユーザーを通報する。同じ対象を重ねて通報しても 204 を返す。
      .post(
        "/",
        requireAuth,
        rateLimit("WRITE_RATE_LIMIT"),
        validateInput(
          "json",
          createReportInput,
          "入力が正しくありません。理由と対象を確認してください",
        ),
        async (c) => {
          const report = await createReport({
            db,
            reporterId: c.get("user").id,
            input: c.req.valid("json"),
          });
          if (report instanceof Error) {
            const { status, error } = matchErrorPartial<
              typeof report,
              { status: 400 | 404 | 500; error: string }
            >(
              report,
              {
                ReportTargetNotFoundError: (e) => ({ status: 404, error: e.message }),
                SelfReportError: (e) => ({ status: 400, error: e.message }),
              },
              (e) => {
                logError(e);
                return {
                  status: 500,
                  error: "通報できませんでした。時間をおいて、もう一度試してください",
                };
              },
            );
            return c.json({ error }, status);
          }
          return c.body(null, 204);
        },
      )
  );
}
