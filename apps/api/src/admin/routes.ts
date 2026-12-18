import { matchErrorPartial } from "errore";
import { Hono } from "hono";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import type { Database } from "../lib/db.ts";
import { INTERNAL_ERROR, validateInput } from "../lib/http.ts";
import { logError } from "../lib/log.ts";
import { adminOf, createRequireAdmin } from "./middleware.ts";
import { createManagedProfileInput, listReportsQuery, resolveReportInput } from "./schemas.ts";
import { listReports } from "./usecases/list-reports.ts";
import { createManagedProfile, listManagedProfiles } from "./usecases/managed-profiles.ts";
import { resolveReport, setPostHidden, setUserSuspended } from "./usecases/moderate.ts";

/** 管理のユースケースが返しうるエラー。 */
type AdminError = Extract<
  Awaited<
    ReturnType<
      typeof listReports | typeof resolveReport | typeof setPostHidden | typeof setUserSuspended
    >
  >,
  Error
>;

/** 管理の操作のエラーを、HTTP のステータスと文言にする。 */
const toResponse = (error: AdminError) =>
  matchErrorPartial<AdminError, { status: 400 | 404 | 500; error: string }>(
    error,
    {
      ReportNotFoundError: (e) => ({ status: 404, error: e.message }),
      AdminTargetNotFoundError: (e) => ({ status: 404, error: e.message }),
      SelfSuspendError: (e) => ({ status: 400, error: e.message }),
    },
    (e) => {
      logError(e);
      return { status: 500, error: INTERNAL_ERROR };
    },
  );

const INVALID_MESSAGE = "入力が正しくありません";

export function createAdminRoutes({ db }: { db: Database }) {
  const requireAdmin = createRequireAdmin({ db });

  return (
    new Hono<SessionEnv>()
      // 管理者本人と、管理者が作った代理のプロフィールの一覧。
      .get("/profiles", requireAuth, requireAdmin, async (c) => {
        const page = await listManagedProfiles({ db, operatorId: adminOf(c.var).id });
        if (page instanceof Error) {
          logError(page);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.json(page);
      })
      // Google のアカウントを持たない、代理のプロフィールを作る。
      .post(
        "/profiles",
        requireAuth,
        requireAdmin,
        validateInput("json", createManagedProfileInput, INVALID_MESSAGE),
        async (c) => {
          const profile = await createManagedProfile({
            db,
            operatorId: adminOf(c.var).id,
            input: c.req.valid("json"),
          });
          if (profile instanceof Error) {
            logError(profile);
            return c.json({ error: INTERNAL_ERROR }, 500);
          }
          return c.json(profile, 201);
        },
      )
      // 通報の一覧。
      .get(
        "/reports",
        requireAuth,
        requireAdmin,
        validateInput("query", listReportsQuery, INVALID_MESSAGE),
        async (c) => {
          const page = await listReports({ db, status: c.req.valid("query").status });
          if (page instanceof Error) {
            const { status, error } = toResponse(page);
            return c.json({ error }, status);
          }
          return c.json(page);
        },
      )
      // 通報を処理済みか却下にする。
      .post(
        "/reports/:id/resolve",
        requireAuth,
        requireAdmin,
        validateInput("json", resolveReportInput, INVALID_MESSAGE),
        async (c) => {
          const result = await resolveReport({
            db,
            reportId: c.req.param("id"),
            status: c.req.valid("json").status,
          });
          if (result instanceof Error) {
            const { status, error } = toResponse(result);
            return c.json({ error }, status);
          }
          return c.json(result);
        },
      )
      // 投稿を非表示にする（PUT）・非表示を解除する（DELETE）。
      .put("/posts/:id/hidden", requireAuth, requireAdmin, async (c) => {
        const result = await setPostHidden({ db, postId: c.req.param("id"), hidden: true });
        if (result instanceof Error) {
          const { status, error } = toResponse(result);
          return c.json({ error }, status);
        }
        return c.json(result);
      })
      .delete("/posts/:id/hidden", requireAuth, requireAdmin, async (c) => {
        const result = await setPostHidden({ db, postId: c.req.param("id"), hidden: false });
        if (result instanceof Error) {
          const { status, error } = toResponse(result);
          return c.json({ error }, status);
        }
        return c.json(result);
      })
      // ユーザーを停止する（PUT）・停止を解除する（DELETE）。
      .put("/users/:publicId/suspended", requireAuth, requireAdmin, async (c) => {
        const result = await setUserSuspended({
          db,
          adminId: adminOf(c.var).id,
          publicId: c.req.param("publicId"),
          suspended: true,
        });
        if (result instanceof Error) {
          const { status, error } = toResponse(result);
          return c.json({ error }, status);
        }
        return c.json(result);
      })
      .delete("/users/:publicId/suspended", requireAuth, requireAdmin, async (c) => {
        const result = await setUserSuspended({
          db,
          adminId: adminOf(c.var).id,
          publicId: c.req.param("publicId"),
          suspended: false,
        });
        if (result instanceof Error) {
          const { status, error } = toResponse(result);
          return c.json({ error }, status);
        }
        return c.json(result);
      })
  );
}
