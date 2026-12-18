import { createMiddleware } from "hono/factory";
import type { SessionEnv } from "../auth/session.ts";
import type { Database } from "../lib/db.ts";
import { INTERNAL_ERROR } from "../lib/http.ts";
import { logError } from "../lib/log.ts";
import { findManagedProfile } from "./repository.ts";

/** 管理者が操作したい代理のプロフィールの公開 ID を載せるヘッダー。 */
export const ACTING_PROFILE_HEADER = "x-acting-profile";

/** 切り替えを断ったことを website に伝えるヘッダー。website は、保存した切り替え先を消す。 */
export const ACTING_PROFILE_REJECTED_HEADER = "x-acting-profile-rejected";

/**
 * リクエストに ACTING_PROFILE_HEADER があれば、c.var.user を代理のプロフィールに置き換え、
 * ログインしている管理者を c.var.operator に入れる。sessionMiddleware の後に使う。
 *
 * 切り替えられるのは、管理者が自分で作った代理のプロフィール（利用停止中・退会済みを除く）だけである。
 * 管理者かどうかは、セッションのクッキーキャッシュではなく DB から読む（ADR 0018）。
 * 切り替えられなければ 403 を返す。ヘッダーを無視して管理者本人として続けると、
 * 代理のプロフィールのつもりで、管理者本人として投稿してしまうためである。
 */
export const createActingProfileMiddleware = ({ db }: { db: Database }) =>
  createMiddleware<SessionEnv>(async (c, next) => {
    const publicId = c.req.header(ACTING_PROFILE_HEADER)?.trim();
    const operator = c.get("user");
    // 未ログインなら、この後の requireAuth が 401 を返す。
    if (!publicId || !operator) {
      return next();
    }

    const profile = await findManagedProfile({ db, operatorId: operator.id, publicId });
    if (profile instanceof Error) {
      logError(profile);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    if (!profile) {
      c.header(ACTING_PROFILE_REJECTED_HEADER, "1");
      return c.json(
        { error: "選んだプロフィールに切り替えられません。プロフィールを選び直してください" },
        403,
      );
    }

    c.set("operator", operator);
    c.set("user", profile);
    return next();
  });
