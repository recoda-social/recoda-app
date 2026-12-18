import {
  likes,
  listeningLogs,
  postEmbeddings,
  postIpLogs,
  posts,
  postSimilarCacheItems,
  postSimilarCaches,
  users,
} from "db";
import type { NewListeningLog, NewPost } from "db";
import type { PostVisibility } from "db/constants";
import {
  and,
  asc,
  eq,
  exists,
  gt,
  inArray,
  isNull,
  notExists,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { Database } from "../lib/db.ts";
import { PostInsertError, PostQueryError } from "./errors.ts";

/**
 * 投稿と、投稿時の IP アドレス、および当日の聴いた曲ログ（未登録のときのみ）を保存する。
 * libSQL の batch は 1 つのトランザクションで実行されるので、片方だけが保存されることはない。
 */
export async function insertPostWithIpLog({
  db,
  post,
  ipAddress,
  listeningLog,
}: {
  db: Database;
  post: NewPost;
  ipAddress: string;
  listeningLog: NewListeningLog;
}) {
  const result = await db
    .batch([
      db.insert(posts).values(post).returning(),
      db.insert(postIpLogs).values({ postId: post.id, userId: post.userId, ipAddress }),
      db.insert(listeningLogs).select(
        db
          .select({
            id: sql<string>`${listeningLog.id}`.as("id"),
            userId: users.id,
            songIsrc: sql<string>`${listeningLog.songIsrc}`.as("song_isrc"),
            listenedOn: sql<string>`${listeningLog.listenedOn}`.as("listened_on"),
            createdAt: sql<number>`${Date.now()}`.as("created_at"),
          })
          .from(users)
          .where(
            and(
              eq(users.id, listeningLog.userId),
              notExists(
                db
                  .select({ id: listeningLogs.id })
                  .from(listeningLogs)
                  .where(
                    and(
                      eq(listeningLogs.userId, listeningLog.userId),
                      eq(listeningLogs.songIsrc, listeningLog.songIsrc),
                      eq(listeningLogs.listenedOn, listeningLog.listenedOn),
                    ),
                  ),
              ),
            ),
          ),
      ),
    ])
    .catch((error: unknown) => new PostInsertError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }

  const [[inserted]] = result;
  if (!inserted) {
    return new PostInsertError({ cause: new Error("INSERT が行を返さなかった") });
  }
  return inserted;
}

// 閲覧者に見せてよい投稿の条件。投稿が削除・非表示でなく、投稿者が利用停止中・退会済みでなく、
// 公開されているか閲覧者本人の投稿である。
const activeAuthor = { suspendedAt: { isNull: true }, deletedAt: { isNull: true } } as const;
const visibleTo = (viewerId: string) => ({
  deletedAt: { isNull: true as const },
  hiddenAt: { isNull: true as const },
  author: activeAuthor,
  OR: [{ visibility: "public" as const }, { userId: viewerId }],
});

// 投稿 1 件として返す列と関連。likes は閲覧者自身のいいねだけを読み、いいね済みかの判定に使う。
const postColumns = (viewerId: string) =>
  ({
    columns: {
      id: true,
      content: true,
      songIsrc: true,
      visibility: true,
      likeCount: true,
      createdAt: true,
    },
    with: {
      author: { columns: { publicId: true, name: true, image: true } },
      song: true,
      likes: { columns: { userId: true }, where: { userId: viewerId } },
    },
  }) as const;

/** 見せてよい投稿を 1 件読む。 */
export const findVisiblePost = ({
  db,
  postId,
  viewerId,
}: {
  db: Database;
  postId: string;
  viewerId: string;
}) =>
  db.query.posts
    .findFirst({ where: { id: postId, ...visibleTo(viewerId) }, ...postColumns(viewerId) })
    .then((post) => post ?? null)
    .catch((error: unknown) => new PostQueryError({ cause: error }));

/** 公開されている投稿をランダムに取得する（ブラインドCDフィード用）。viewerId が null のときは未ログイン扱い。 */
export async function findRandomPublicPosts({
  db,
  viewerId,
  limit,
  excludeIds,
}: {
  db: Database;
  viewerId: string | null;
  limit: number;
  excludeIds: ReadonlyArray<string>;
}) {
  const conditions = [
    eq(posts.visibility, "public"),
    isNull(posts.deletedAt),
    isNull(posts.hiddenAt),
    isNull(users.suspendedAt),
    isNull(users.deletedAt),
  ];
  if (excludeIds.length > 0) {
    conditions.push(notInArray(posts.id, [...excludeIds]));
  }

  const picked = await db
    .select({ id: posts.id })
    .from(posts)
    .innerJoin(users, eq(posts.userId, users.id))
    .where(and(...conditions))
    .orderBy(sql`RANDOM()`)
    .limit(limit)
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (picked instanceof Error) {
    return picked;
  }
  if (picked.length === 0) {
    return [];
  }

  const ids = picked.map((row) => row.id);
  const rows = await db.query.posts
    .findMany({
      where: { id: { in: ids } },
      columns: {
        id: true,
        content: true,
        songIsrc: true,
        visibility: true,
        likeCount: true,
        createdAt: true,
      },
      with: {
        author: { columns: { publicId: true, name: true, image: true } },
        song: true,
        likes: viewerId
          ? { columns: { userId: true }, where: { userId: viewerId } }
          : { columns: { userId: true }, where: { userId: "" } },
      },
    })
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (rows instanceof Error) {
    return rows;
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    if (!row) {
      return [];
    }
    return [viewerId ? row : { ...row, likes: [] }];
  });
}

/**
 * ユーザーの見せてよい投稿を、新しい順に読む。
 * before を渡すと、その投稿（作成日時と ID）より古いものだけを読む。
 */
export const findVisiblePostsByAuthor = ({
  db,
  publicId,
  viewerId,
  before,
  limit,
}: {
  db: Database;
  publicId: string;
  viewerId: string;
  before: { createdAt: Date; id: string } | null;
  limit: number;
}) =>
  db.query.posts
    .findMany({
      where: {
        ...visibleTo(viewerId),
        author: { ...activeAuthor, publicId },
        ...(before && {
          AND: [
            {
              OR: [
                { createdAt: { lt: before.createdAt } },
                { createdAt: { eq: before.createdAt }, id: { lt: before.id } },
              ],
            },
          ],
        }),
      },
      orderBy: { createdAt: "desc", id: "desc" },
      limit,
      ...postColumns(viewerId),
    })
    .catch((error: unknown) => new PostQueryError({ cause: error }));

/** 他人に見せてよい公開投稿を、ID で読む。非公開・削除・非表示・利用停止・退会の投稿は本人分も含めて結果に含めない。順序は ids と同じにする。 */
export const findVisiblePostsByIds = async ({
  db,
  ids,
  viewerId,
}: {
  db: Database;
  ids: Array<string>;
  viewerId: string;
}) => {
  if (ids.length === 0) {
    return [];
  }
  const rows = await db.query.posts
    .findMany({
      where: {
        id: { in: ids },
        deletedAt: { isNull: true },
        hiddenAt: { isNull: true },
        visibility: "public",
        author: activeAuthor,
      },
      ...postColumns(viewerId),
    })
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (rows instanceof Error) {
    return rows;
  }
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

// visibleTo と同じ条件を、update と insert … select の where に書ける形にする。
const visibleWhere = (db: Database, postId: string, viewerId: string) =>
  and(
    eq(posts.id, postId),
    isNull(posts.deletedAt),
    isNull(posts.hiddenAt),
    or(eq(posts.visibility, "public"), eq(posts.userId, viewerId)),
    inArray(
      posts.userId,
      db
        .select({ id: users.id })
        .from(users)
        .where(and(isNull(users.suspendedAt), isNull(users.deletedAt))),
    ),
  );

// like_count を likes の行数に合わせ直し、閲覧者に見せてよい投稿なら新しい件数を返す。
// 増減ではなく数え直すので、同じ操作が重なっても件数がずれない。
// いいねは投稿の内容の変更ではないので、updated_at を変えない。
// set に updated_at を渡すと、Drizzle は $onUpdate を呼ばない。列そのものを渡して、今の値を保つ。
const recountLikes = (db: Database, postId: string, viewerId: string) =>
  db
    .update(posts)
    .set({ likeCount: db.$count(likes, eq(likes.postId, posts.id)), updatedAt: posts.updatedAt })
    .where(visibleWhere(db, postId, viewerId))
    .returning({ likeCount: posts.likeCount });

/**
 * いいねを付ける（liked が true）か外し（false）、新しい件数を返す。付け済みに付ける・無いものを外す場合は何もしない。
 * 見せてよい投稿でなければ、いいねを保存せずに null を返す。
 */
export const writeLike = async ({
  db,
  userId,
  postId,
  liked,
}: {
  db: Database;
  userId: string;
  postId: string;
  liked: boolean;
}) => {
  // 付けるときも外すときも、見せてよい投稿があるときだけ操作する。
  const write = liked
    ? db
        .insert(likes)
        .select(
          db
            .select({
              userId: sql<string>`${userId}`.as("user_id"),
              postId: posts.id,
              createdAt: sql<number>`${Date.now()}`.as("created_at"),
            })
            .from(posts)
            .where(visibleWhere(db, postId, userId)),
        )
        .onConflictDoNothing()
    : db.delete(likes).where(
        and(
          eq(likes.userId, userId),
          eq(likes.postId, postId),
          exists(
            db
              .select({ id: posts.id })
              .from(posts)
              .where(visibleWhere(db, postId, userId)),
          ),
        ),
      );
  const result = await db
    .batch([write, recountLikes(db, postId, userId)])
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  return result[1][0]?.likeCount ?? null;
};

/**
 * 本人の投稿を論理削除し、埋め込みの行を消す。消した投稿の ID を返す。
 * 他人の投稿、無い投稿、削除済みの投稿なら、何もせずに null を返す。
 */
export const softDeletePost = async ({
  db,
  postId,
  userId,
}: {
  db: Database;
  postId: string;
  userId: string;
}) => {
  const own = and(eq(posts.id, postId), eq(posts.userId, userId), isNull(posts.deletedAt));
  const result = await db
    .batch([
      db.update(posts).set({ deletedAt: new Date() }).where(own).returning({ id: posts.id }),
      // 投稿を消せたときだけ、埋め込みも消す（他人の投稿の埋め込みを消さない）。
      db.delete(postEmbeddings).where(
        and(
          eq(postEmbeddings.postId, postId),
          exists(
            db
              .select({ id: posts.id })
              .from(posts)
              .where(and(eq(posts.id, postId), eq(posts.userId, userId))),
          ),
        ),
      ),
    ])
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }
  return result[0][0]?.id ?? null;
};

/**
 * 本人の投稿の公開範囲を変え、変えた後の公開範囲を返す。
 * 他人の投稿、無い投稿、削除済みの投稿なら、何もせずに null を返す。
 * 公開範囲は投稿の内容の変更ではないので、updated_at を変えない（recountLikes と同じ理由）。
 */
export const updatePostVisibility = ({
  db,
  postId,
  userId,
  visibility,
}: {
  db: Database;
  postId: string;
  userId: string;
  visibility: PostVisibility;
}) =>
  db
    .update(posts)
    .set({
      visibility,
      // 非公開にしたら共有済みの印も消す。公開に戻しても、もう一度共有するまで未ログインの人には見せない。
      ...(visibility === "private" && { sharedAt: null }),
      updatedAt: posts.updatedAt,
    })
    .where(and(eq(posts.id, postId), eq(posts.userId, userId), isNull(posts.deletedAt)))
    .returning({ id: posts.id, visibility: posts.visibility })
    .then(([row]) => row ?? null)
    .catch((error: unknown) => new PostQueryError({ cause: error }));

/**
 * 本人の投稿を公開にし、共有済みの印（shared_at）を付ける。共有済みの日時と公開範囲を返す。
 * すでに共有済みなら、最初に共有した日時を保つ。
 * 他人の投稿、無い投稿、削除済みの投稿なら、何もせずに null を返す。
 * 公開範囲と同じく、投稿の内容の変更ではないので、updated_at を変えない。
 */
export const markPostShared = ({
  db,
  postId,
  userId,
  now,
}: {
  db: Database;
  postId: string;
  userId: string;
  now: Date;
}) =>
  db
    .update(posts)
    .set({
      visibility: "public",
      sharedAt: sql`coalesce(${posts.sharedAt}, ${now.getTime()})`,
      updatedAt: posts.updatedAt,
    })
    .where(and(eq(posts.id, postId), eq(posts.userId, userId), isNull(posts.deletedAt)))
    .returning({ id: posts.id, visibility: posts.visibility, sharedAt: posts.sharedAt })
    .then(([row]) => row ?? null)
    .catch((error: unknown) => new PostQueryError({ cause: error }));

// 未ログインの人のいいねは無いので、どの行にも当たらない閲覧者 ID で postColumns を使う。
export const NO_VIEWER = "";

/**
 * 未ログインの人に見せてよい投稿（公開かつ共有済みで、削除・非表示でなく、投稿者が有効）を 1 件読む。
 * 条件に当たらなければ null を返す。
 */
export const findSharedPost = ({ db, postId }: { db: Database; postId: string }) =>
  db.query.posts
    .findFirst({
      where: {
        id: postId,
        deletedAt: { isNull: true },
        hiddenAt: { isNull: true },
        visibility: "public",
        sharedAt: { isNotNull: true },
        author: activeAuthor,
      },
      ...postColumns(NO_VIEWER),
    })
    .then((post) => post ?? null)
    .catch((error: unknown) => new PostQueryError({ cause: error }));

/** 有効期限内の類似検索キャッシュ（親行と順位付きアイテム行）を 1 バッチで読む。無ければ null。 */
export const findValidSimilarCache = async ({
  db,
  postId,
  includeSameSong,
  now,
}: {
  db: Database;
  postId: string;
  includeSameSong: boolean;
  now: Date;
}) => {
  const sameSongFlag = includeSameSong ? 1 : 0;
  const result = await db
    .batch([
      db
        .select({ expiresAt: postSimilarCaches.expiresAt })
        .from(postSimilarCaches)
        .where(
          and(
            eq(postSimilarCaches.postId, postId),
            eq(postSimilarCaches.includeSameSong, sameSongFlag),
            gt(postSimilarCaches.expiresAt, now),
          ),
        )
        .limit(1),
      db
        .select({ similarPostId: postSimilarCacheItems.similarPostId })
        .from(postSimilarCacheItems)
        .where(
          and(
            eq(postSimilarCacheItems.postId, postId),
            eq(postSimilarCacheItems.includeSameSong, sameSongFlag),
          ),
        )
        .orderBy(asc(postSimilarCacheItems.rank)),
    ])
    .catch((error: unknown) => new PostQueryError({ cause: error }));
  if (result instanceof Error) {
    return result;
  }

  const [cache] = result[0];
  if (!cache) {
    return null;
  }
  return {
    postIds: result[1].map((row) => row.similarPostId),
    expiresAt: cache.expiresAt,
  };
};

/** 類似検索キャッシュ（親行とアイテム行）を 1 トランザクションで保存する。 */
export const saveSimilarCache = async ({
  db,
  postId,
  includeSameSong,
  similarPostIds,
  expiresAt,
}: {
  db: Database;
  postId: string;
  includeSameSong: boolean;
  similarPostIds: ReadonlyArray<string>;
  expiresAt: Date;
}) => {
  const sameSongFlag = includeSameSong ? 1 : 0;
  const upsertCache = db
    .insert(postSimilarCaches)
    .values({ postId, includeSameSong: sameSongFlag, expiresAt })
    .onConflictDoUpdate({
      target: [postSimilarCaches.postId, postSimilarCaches.includeSameSong],
      set: { expiresAt, createdAt: new Date() },
    });
  const clearItems = db
    .delete(postSimilarCacheItems)
    .where(
      and(
        eq(postSimilarCacheItems.postId, postId),
        eq(postSimilarCacheItems.includeSameSong, sameSongFlag),
      ),
    );

  const statements =
    similarPostIds.length > 0
      ? ([
          upsertCache,
          clearItems,
          db.insert(postSimilarCacheItems).values(
            similarPostIds.map((similarPostId, rank) => ({
              postId,
              includeSameSong: sameSongFlag,
              rank,
              similarPostId,
            })),
          ),
        ] as const)
      : ([upsertCache, clearItems] as const);

  return db
    .batch(statements)
    .then(() => undefined)
    .catch((error: unknown) => new PostQueryError({ cause: error }));
};
