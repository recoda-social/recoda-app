import { postEmbeddings, posts, reports, sessions, users } from "db";
import type { ReportStatus } from "db";
import { eq } from "drizzle-orm";
import type { Database } from "../lib/db.ts";
import { AdminQueryError } from "./errors.ts";

/** ユーザーが管理者か。 */
export const findIsAdmin = ({ db, userId }: { db: Database; userId: string }) =>
  db.query.users
    .findFirst({ where: { id: userId }, columns: { isAdmin: true } })
    .then((user) => user?.isAdmin ?? false)
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/**
 * 管理者が作った代理のプロフィールを、公開 ID で読む。切り替えに使う。
 * 管理者でない、自分が作ったものでない、利用停止中・退会済みのときは null を返す。
 */
export const findManagedProfile = async ({
  db,
  operatorId,
  publicId,
}: {
  db: Database;
  operatorId: string;
  publicId: string;
}) => {
  const [isAdmin, profile] = await Promise.all([
    findIsAdmin({ db, userId: operatorId }),
    db.query.users
      .findFirst({
        where: {
          publicId,
          managedBy: operatorId,
          suspendedAt: { isNull: true },
          deletedAt: { isNull: true },
        },
      })
      .then((user) => user ?? null)
      .catch((error: unknown) => new AdminQueryError({ cause: error })),
  ]);
  if (isAdmin instanceof Error) {
    return isAdmin;
  }
  if (profile instanceof Error) {
    return profile;
  }
  return isAdmin ? profile : null;
};

/** 管理者が作った代理のプロフィールを、作った順に読む（退会済みは除く）。 */
export const findManagedProfiles = ({ db, operatorId }: { db: Database; operatorId: string }) =>
  db.query.users
    .findMany({
      where: { managedBy: operatorId, deletedAt: { isNull: true } },
      orderBy: { createdAt: "asc" },
      columns: { publicId: true, name: true, bio: true, createdAt: true, suspendedAt: true },
    })
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/** 管理者の公開 ID と表示名を読む。 */
export const findOperator = ({ db, operatorId }: { db: Database; operatorId: string }) =>
  db.query.users
    .findFirst({ where: { id: operatorId }, columns: { publicId: true, name: true } })
    .then((user) => user ?? null)
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/** 代理のプロフィールの行を足し、足した行を返す。 */
export const insertManagedProfile = ({
  db,
  values,
}: {
  db: Database;
  values: Pick<
    typeof users.$inferInsert,
    "id" | "publicId" | "email" | "name" | "bio" | "managedBy" | "nameSetAt"
  >;
}) =>
  db
    .insert(users)
    .values(values)
    .returning({
      publicId: users.publicId,
      name: users.name,
      bio: users.bio,
      createdAt: users.createdAt,
      suspendedAt: users.suspendedAt,
    })
    .then(([row]) => row ?? null)
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/** 状態ごとの通報を、新しい順に読む。 */
export const findReports = ({
  db,
  status,
  limit,
}: {
  db: Database;
  status: ReportStatus;
  limit: number;
}) =>
  db.query.reports
    .findMany({
      where: { status },
      orderBy: { createdAt: "desc" },
      limit,
      columns: { id: true, reason: true, detail: true, status: true, createdAt: true },
      with: {
        reporter: { columns: { publicId: true, name: true } },
        targetUser: { columns: { publicId: true, name: true, suspendedAt: true } },
        post: { columns: { id: true, content: true, hiddenAt: true, deletedAt: true } },
      },
    })
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/** 通報の状態を変える。変えた通報の ID を返し、通報が無ければ null を返す。 */
export const updateReportStatus = ({
  db,
  reportId,
  status,
}: {
  db: Database;
  reportId: string;
  status: Exclude<ReportStatus, "open">;
}) =>
  db
    .update(reports)
    .set({ status, resolvedAt: new Date() })
    .where(eq(reports.id, reportId))
    .returning({ id: reports.id })
    .then(([row]) => row?.id ?? null)
    .catch((error: unknown) => new AdminQueryError({ cause: error }));

/**
 * 投稿を非表示にする（hidden が true）か、非表示を解除する。非表示にするときは、埋め込みの行も消す。
 * 変えた投稿の ID を返し、投稿が無ければ null を返す。
 * 非表示は投稿の内容の変更ではないので、updated_at を変えない（set に列そのものを渡し、$onUpdate を止める）。
 */
export const updatePostHidden = async ({
  db,
  postId,
  hidden,
}: {
  db: Database;
  postId: string;
  hidden: boolean;
}) => {
  const update = db
    .update(posts)
    .set({ hiddenAt: hidden ? new Date() : null, updatedAt: posts.updatedAt })
    .where(eq(posts.id, postId))
    .returning({ id: posts.id });
  const result = await (
    hidden
      ? db.batch([update, db.delete(postEmbeddings).where(eq(postEmbeddings.postId, postId))])
      : db.batch([update])
  ).catch((error: unknown) => new AdminQueryError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  return result[0][0]?.id ?? null;
};

/**
 * ユーザーを停止する（suspended が true）か、停止を解除する。停止するときは、セッションをすべて消す。
 * 変えたユーザーの内部 ID を返し、ユーザーが無ければ null を返す。
 */
export const updateUserSuspended = async ({
  db,
  userId,
  suspended,
}: {
  db: Database;
  userId: string;
  suspended: boolean;
}) => {
  const update = db
    .update(users)
    .set({ suspendedAt: suspended ? new Date() : null })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  const result = await (
    suspended
      ? db.batch([update, db.delete(sessions).where(eq(sessions.userId, userId))])
      : db.batch([update])
  ).catch((error: unknown) => new AdminQueryError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  return result[0][0]?.id ?? null;
};

/** 公開 ID のユーザーの内部 ID を読む（退会済みは除く）。 */
export const findUserIdByPublicId = ({ db, publicId }: { db: Database; publicId: string }) =>
  db.query.users
    .findFirst({ where: { publicId, deletedAt: { isNull: true } }, columns: { id: true } })
    .then((user) => user?.id ?? null)
    .catch((error: unknown) => new AdminQueryError({ cause: error }));
