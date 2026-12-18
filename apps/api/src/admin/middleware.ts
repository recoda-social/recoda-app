import { createMiddleware } from "hono/factory";
import type { SessionUser } from "../auth/session.ts";
import type { Database } from "../lib/db.ts";
import { logError } from "../lib/log.ts";
import { findIsAdmin } from "./repository.ts";

/**
 * ログインしている人が管理者でなければ 403 を返す。requireAuth の後に使う。
 * 代理のプロフィールに切り替えているときは、切り替えた管理者（c.var.operator）を確かめる。
 * 管理者かどうかはセッションのクッキーキャッシュではなく DB から読む（外した権限がすぐに効くように）。
 */
export const createRequireAdmin = ({ db }: { db: Database }) =>
  createMiddleware<{ Variables: { user: SessionUser; operator: SessionUser | null } }>(
    async (c, next) => {
      const isAdmin = await findIsAdmin({ db, userId: adminOf(c.var).id });
      if (isAdmin instanceof Error) {
        logError(isAdmin);
        return c.json({ error: "管理者かどうかを確かめられませんでした" }, 500);
      }
      if (!isAdmin) {
        return c.json({ error: "管理者だけが使えます" }, 403);
      }
      return next();
    },
  );

/** ログインしている人。代理のプロフィールに切り替えていれば、切り替えた管理者。 */
export const adminOf = (vars: { user: SessionUser; operator: SessionUser | null }) =>
  vars.operator ?? vars.user;
