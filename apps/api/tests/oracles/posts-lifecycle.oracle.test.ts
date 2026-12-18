/**
 * This oracle owns the post lifecycle for Recoda: reading a post, paginating an
 * author's posts, liking and unliking, changing visibility, and soft-deleting,
 * checked against production use cases and SQL projections.
 * It owns `src/posts/usecases/{get-post,list-posts-by-author,like-post,update-post-visibility,delete-post}.ts`.
 * (Pagination cursor parsing is owned by `post-cursor.oracle.test.ts`.)
 *
 * ```ts
 * getPost({ db, postId, viewerId })                     // → view when active and (public or owner); PostNotFoundError otherwise
 * listPostsByAuthor({ db, publicId, viewerId, before }) // → visible posts ordered by (createdAt desc, id desc), paged at 20 items
 * setLike({ db, userId, postId, liked })                // → { likeCount, likedByMe: liked } when visible (updatedAt unchanged); PostNotFoundError and DB unchanged otherwise
 * setPostVisibility({ db, postId, userId, visibility }) // → { id, visibility } for owner's non-deleted post (updatedAt & hiddenAt unchanged); PostNotFoundError otherwise
 * deletePost({ db, postId, userId })                    // → null for owner's non-deleted post (deletes embedding); PostNotFoundError otherwise
 * ```
 *
 * Why can an unlike on a private post break the counter? Calling `setLike({ liked: false })`
 * after the author hides or privatizes the post should return `PostNotFoundError` and
 * leave stored state untouched, instead of deleting the `likes` row while skipping the
 * `likeCount` recount.
 *
 * The moving parts are post visibility (whether a post is deleted, admin-hidden,
 * private, or owned by a suspended/deleted user), the like set (whose size must
 * always equal `posts.likeCount`), author mutations (which never alter `updatedAt` or
 * `hiddenAt` on visibility changes and always strip embeddings on delete), and bounded
 * SQL projections (selecting only public view columns and at most `PAGE_SIZE + 1` rows).
 *
 * The laws. Visibility and pagination (P1): for every sequence of likes, visibility
 * switches, deletes, admin hides, user suspensions, and account deletions, `getPost`
 * returns the post with exact `likeCount` and `likedByMe` iff the post is active and
 * either public or viewed by its author, `listPostsByAuthor` traversal yields the author's
 * visible posts in `(createdAt desc, id desc)` order with exact page count at 20 items,
 * and SQL queries project only the public view columns and fetch at most 21 rows per page.
 * Likes (P2): for every sequence, `setLike` is idempotent on visible posts without changing
 * `updatedAt`, returns `PostNotFoundError` without mutating `likes` or `likeCount` on
 * invisible posts, and `posts.likeCount` always equals the number of rows in `likes`.
 * Author mutations (P3): `setPostVisibility` and `deletePost` affect only the author's
 * non-deleted post, preserve `updatedAt` and `hiddenAt` on visibility changes, remove
 * `postEmbeddings` on delete, and return `PostNotFoundError` with no DB change otherwise.
 * Errors as values (P5): every valid call returns a value or domain `Error` without throwing;
 * when a database statement fails each use case returns `PostQueryError` with the failure in
 * its cause chain, and when a stored row is malformed `getPost` and `listPostsByAuthor` return
 * `PostOutputError`.
 *
 * The model tracks an in-memory map of users (`suspended`, `deleted`) and posts
 * (`author`, `visibility`, `hidden`, `deleted`, `hasEmbedding`, `createdAt`, `likes`).
 * Each history runs against a freshly cleared in-memory libSQL database with migrations
 * applied once per worker. After every step, the driver records the call result, SQL
 * projection metadata, and a snapshot of `posts`, `likes`, `postEmbeddings`, and `sessions`.
 *
 * Limits. Direct `setPostVisibility` / `deletePost` / `setLike` calls by a suspended
 * or deleted user are filtered out in `resolve` because suspending or deleting an
 * account deletes all active sessions at the HTTP boundary.
 */
import type { InStatement, TransactionMode } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { sql } from "drizzle-orm";
import fc from "fast-check";
import { likes, postEmbeddings, posts, sessions, songs, users } from "db";
import { setPostHidden, setUserSuspended } from "../../src/admin/usecases/moderate.ts";
import type { Database } from "../../src/lib/db.ts";
import { deletePost } from "../../src/posts/usecases/delete-post.ts";
import { getPost } from "../../src/posts/usecases/get-post.ts";
import { setLike } from "../../src/posts/usecases/like-post.ts";
import { listPostsByAuthor } from "../../src/posts/usecases/list-posts-by-author.ts";
import { setPostVisibility } from "../../src/posts/usecases/update-post-visibility.ts";
import { deleteAccount } from "../../src/users/usecases/delete-account.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/posts/{repository.ts,schemas.ts,usecases/*.ts}; " +
  "apps/api/tests/posts/usecases/{likes,visibility,delete-post}.test.ts; " +
  "AGENTS.md (errore). " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: unlike on an invisible post must not mutate likes/likeCount.";

const SEEDS = [20_261_208];
const T0 = Date.UTC(2026, 10, 1, 0, 0, 0);
const MAX_DATE_MS = 8_640_000_000_000_000;
const NOT_FOUND_TEMPLATE = "投稿 <id> は見つかりません。削除されたか、URL が間違っています";
const OUTPUT_ERROR_TEMPLATE = "投稿 <id> を応答の形に変換できませんでした";
const EXPECTED_SQL_COLS = [
  "author",
  "content",
  "createdAt",
  "id",
  "likeCount",
  "likes",
  "song",
  "songIsrc",
  "visibility",
];
const EXPECTED_AUTHOR_SQL_KEYS = ["image", "name", "publicId"];
const EXPECTED_LIKE_SQL_KEYS = ["userId"];

type UserNum = 1 | 2;
type PostSlot = 0 | 1 | 2 | 3; // 3 = unknown post id "no-such-post"
type Visibility = "public" | "private";
type SeedMode = "small" | "exact20" | "over20";
type FaultOp =
  | "none"
  | "getPost"
  | "listPostsByAuthor"
  | "setLike"
  | "setPostVisibility"
  | "deletePost"
  | "corruptGetPost"
  | "corruptListPostsByAuthor";

const USER_ID: Record<UserNum, string> = { 1: "u1", 2: "u2" };
const PUBLIC_ID: Record<UserNum, string> = { 1: "u10000000001", 2: "u20000000002" };
const BASE_POST_IDS = ["p00", "p01", "p02"] as const;
const UNKNOWN_POST_ID = "no-such-post";
const postIdOf = (slot: PostSlot) => (slot === 3 ? UNKNOWN_POST_ID : BASE_POST_IDS[slot]);

type Action =
  | { kind: "like"; user: UserNum; post: PostSlot; liked: boolean }
  | { kind: "visibility"; user: UserNum; post: PostSlot; visibility: Visibility }
  | { kind: "deletePost"; user: UserNum; post: PostSlot }
  | { kind: "hidePost"; post: PostSlot; hidden: boolean }
  | { kind: "suspendUser"; user: UserNum; suspended: boolean }
  | { kind: "deleteAccount"; user: UserNum }
  | { kind: "getPost"; viewer: UserNum; post: PostSlot }
  | { kind: "listPosts"; author: UserNum; viewer: UserNum };

type History = {
  seedMode: SeedMode;
  faultOp: FaultOp;
  actions: ReadonlyArray<Action>;
};

type Plan = {
  seedMode: SeedMode;
  faultOp: FaultOp;
  actions: ReadonlyArray<Action>;
};

/** Filter out mutations issued by currently suspended or deleted users (limit: sessions are cleared on suspend/delete). */
function resolveLifecycle(h: History): Plan {
  const suspended: Record<UserNum, boolean> = { 1: false, 2: false };
  const deleted: Record<UserNum, boolean> = { 1: false, 2: false };
  const actions: Array<Action> = [];
  for (const a of h.actions) {
    if (a.kind === "suspendUser") {
      if (!deleted[a.user]) {
        suspended[a.user] = a.suspended;
      }
      actions.push(a);
    } else if (a.kind === "deleteAccount") {
      if (!deleted[a.user] && !suspended[a.user]) {
        deleted[a.user] = true;
        actions.push(a);
      }
    } else if (a.kind === "like" || a.kind === "visibility" || a.kind === "deletePost") {
      if (!deleted[a.user] && !suspended[a.user]) {
        actions.push(a);
      }
    } else {
      actions.push(a);
    }
  }
  return { seedMode: h.seedMode, faultOp: h.faultOp, actions };
}

type PostState = {
  id: string;
  author: UserNum;
  content: string;
  visibility: Visibility;
  hidden: boolean;
  deleted: boolean;
  hasEmbedding: boolean;
  createdAt: number;
  likes: Set<UserNum>;
};

type DbRowView = {
  id: string;
  visibility: Visibility;
  likeCount: number;
  actualLikes: number;
  updatedAtSame: boolean | null;
  hidden: boolean;
  deleted: boolean;
  hasEmbedding: boolean;
};

type ExpectedResult =
  | { error: string; message?: string }
  | { likeCount: number; likedByMe: boolean }
  | { id: string; visibility: Visibility }
  | { deleted: null }
  | { hidden: boolean }
  | { suspended: boolean }
  | { deletedAccount: boolean }
  | PostViewSummary
  | { posts: ReadonlyArray<PostViewSummary> };

type StepExpected = {
  kind: Action["kind"];
  result: ExpectedResult;
  dbRows: ReadonlyArray<DbRowView>;
  sessionsEmptyForInactive: boolean;
};

type PostViewSummary = {
  id: string;
  content: string;
  createdAtMs: number | null;
  author: {
    publicId: string;
    name: string;
    image: string | null;
  };
  songIsrc: string | undefined;
  visibility: Visibility;
  likeCount: number;
  likedByMe: boolean;
};

type ModelOutput = {
  initialDbRows: ReadonlyArray<DbRowView>;
  steps: ReadonlyArray<StepExpected>;
  finalLists: Record<FinalListKey, ReadonlyArray<PostViewSummary>>;
};

type FinalListKey = "1/1" | "1/2" | "2/1" | "2/2";

function makeInitialPosts(seedMode: SeedMode): Map<string, PostState> {
  const map = new Map<string, PostState>();
  const base: ReadonlyArray<{ id: string; author: UserNum; createdAt: number }> = [
    { id: "p00", author: 1, createdAt: T0 },
    { id: "p01", author: 1, createdAt: T0 }, // tie on createdAt with p00
    { id: "p02", author: 2, createdAt: T0 + 1000 },
  ];
  for (const b of base) {
    map.set(b.id, {
      id: b.id,
      author: b.author,
      content: `content ${b.id}`,
      visibility: "public",
      hidden: false,
      deleted: false,
      hasEmbedding: true,
      createdAt: b.createdAt,
      likes: new Set(),
    });
  }
  if (seedMode === "exact20") {
    // 18 extra public posts for u1 + p00 + p01 = exact 20 visible posts (1 page)
    for (let i = 0; i < 18; i++) {
      const id = `b${String(i).padStart(2, "0")}`;
      map.set(id, {
        id,
        author: 1,
        content: `content ${id}`,
        visibility: "public",
        hidden: false,
        deleted: false,
        hasEmbedding: true,
        createdAt: T0 + 2000 + Math.floor(i / 4) * 1000,
        likes: new Set(),
      });
    }
  } else if (seedMode === "over20") {
    // 23 extra posts for u1 spanning >20 visible posts (2 pages) with ties, private, deleted, hidden
    for (let i = 0; i < 23; i++) {
      const id = `b${String(i).padStart(2, "0")}`;
      map.set(id, {
        id,
        author: 1,
        content: `content ${id}`,
        visibility: i === 2 || i === 15 ? "private" : "public",
        hidden: i === 5,
        deleted: i === 7,
        hasEmbedding: i !== 5 && i !== 7,
        createdAt: T0 + 2000 + Math.floor(i / 4) * 1000,
        likes: new Set(),
      });
    }
  }
  return map;
}

const notFoundExpected = () => ({
  error: "PostNotFoundError",
  message: NOT_FOUND_TEMPLATE,
});

function modelLifecycle(plan: Plan): ModelOutput {
  const userState: Record<UserNum, { suspended: boolean; deleted: boolean }> = {
    1: { suspended: false, deleted: false },
    2: { suspended: false, deleted: false },
  };
  const postMap = makeInitialPosts(plan.seedMode);

  const isVisible = (p: PostState, viewer: UserNum) =>
    !p.deleted &&
    !p.hidden &&
    !userState[p.author].deleted &&
    !userState[p.author].suspended &&
    (p.visibility === "public" || p.author === viewer);

  const toView = (p: PostState, viewer: UserNum): PostViewSummary => ({
    id: p.id,
    content: p.content,
    createdAtMs: p.createdAt,
    author: {
      publicId: PUBLIC_ID[p.author],
      name: `User${p.author}`,
      image: null,
    },
    songIsrc: "JPP302300157",
    visibility: p.visibility,
    likeCount: p.likes.size,
    likedByMe: p.likes.has(viewer),
  });

  const listFor = (author: UserNum, viewer: UserNum): ReadonlyArray<PostViewSummary> => {
    if (userState[author].deleted || userState[author].suspended) {
      return [];
    }
    return [...postMap.values()]
      .filter((p) => p.author === author && isVisible(p, viewer))
      .sort((a, b) => b.createdAt - a.createdAt || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0))
      .map((p) => toView(p, viewer));
  };

  const snapshot = (): ReadonlyArray<DbRowView> =>
    [...postMap.values()]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((p) => ({
        id: p.id,
        visibility: p.visibility,
        likeCount: p.likes.size,
        actualLikes: p.likes.size,
        updatedAtSame: p.deleted ? null : true,
        hidden: p.hidden,
        deleted: p.deleted,
        hasEmbedding: p.hasEmbedding,
      }));

  const initialDbRows = snapshot();
  const steps: Array<StepExpected> = [];

  for (const a of plan.actions) {
    let result: ExpectedResult;
    if (a.kind === "like") {
      const pid = postIdOf(a.post);
      const p = postMap.get(pid);
      if (!p || !isVisible(p, a.user)) {
        result = notFoundExpected();
      } else {
        if (a.liked) {
          p.likes.add(a.user);
        } else {
          p.likes.delete(a.user);
        }
        result = { likeCount: p.likes.size, likedByMe: a.liked };
      }
    } else if (a.kind === "visibility") {
      const pid = postIdOf(a.post);
      const p = postMap.get(pid);
      if (!p || p.author !== a.user || p.deleted) {
        result = notFoundExpected();
      } else {
        p.visibility = a.visibility;
        result = { id: p.id, visibility: p.visibility };
      }
    } else if (a.kind === "deletePost") {
      const pid = postIdOf(a.post);
      const p = postMap.get(pid);
      if (!p || p.author !== a.user || p.deleted) {
        result = notFoundExpected();
      } else {
        p.deleted = true;
        p.hasEmbedding = false;
        result = { deleted: null };
      }
    } else if (a.kind === "hidePost") {
      const pid = postIdOf(a.post);
      const p = postMap.get(pid);
      if (!p) {
        result = { error: "AdminTargetNotFoundError" };
      } else {
        p.hidden = a.hidden;
        if (a.hidden) {
          p.hasEmbedding = false;
        }
        result = { hidden: a.hidden };
      }
    } else if (a.kind === "suspendUser") {
      if (userState[a.user].deleted) {
        result = { error: "AdminTargetNotFoundError" };
      } else {
        userState[a.user].suspended = a.suspended;
        result = { suspended: a.suspended };
      }
    } else if (a.kind === "deleteAccount") {
      userState[a.user].deleted = true;
      for (const p of postMap.values()) {
        if (p.author === a.user) {
          p.hasEmbedding = false;
        }
        p.likes.delete(a.user);
      }
      result = { deletedAccount: true };
    } else if (a.kind === "getPost") {
      const pid = postIdOf(a.post);
      const p = postMap.get(pid);
      if (!p || !isVisible(p, a.viewer)) {
        result = notFoundExpected();
      } else {
        result = toView(p, a.viewer);
      }
    } else {
      const items = listFor(a.author, a.viewer);
      result = { posts: items };
    }

    steps.push({
      kind: a.kind,
      result,
      dbRows: snapshot(),
      sessionsEmptyForInactive: true,
    });
  }

  const finalLists: ModelOutput["finalLists"] = {
    "1/1": listFor(1, 1),
    "1/2": listFor(1, 2),
    "2/1": listFor(2, 1),
    "2/2": listFor(2, 2),
  };

  return { initialDbRows, steps, finalLists };
}

let sharedDb: Database | null = null;

async function getResetDb(): Promise<Database> {
  if (!sharedDb) {
    sharedDb = await createTestDb();
  }
  await sharedDb.batch([
    sharedDb.delete(likes),
    sharedDb.delete(postEmbeddings),
    sharedDb.delete(posts),
    sharedDb.delete(sessions),
    sharedDb.delete(users),
    sharedDb.delete(songs),
  ]);
  return sharedDb;
}

async function seedDb(db: Database, seedMode: SeedMode) {
  const t0 = new Date(T0);
  await db.insert(users).values([
    {
      id: "admin",
      name: "Admin",
      email: "adm@example.com",
      publicId: "admin0000001",
      isAdmin: true,
    },
    { id: "u1", name: "User1", email: "u1@example.com", publicId: "u10000000001" },
    { id: "u2", name: "User2", email: "u2@example.com", publicId: "u20000000002" },
  ]);
  await db.insert(songs).values({
    isrc: "JPP302300157",
    appleSongId: "1679278167",
    title: "Idol",
    artistName: "YOASOBI",
    albumName: "Idol",
    durationMs: 213_000,
    fetchedAt: t0,
  });
  await db.insert(sessions).values([
    {
      id: "s1",
      token: "tok1",
      userId: "u1",
      expiresAt: new Date(T0 + 86_400_000),
      createdAt: t0,
      updatedAt: t0,
    },
    {
      id: "s2",
      token: "tok2",
      userId: "u2",
      expiresAt: new Date(T0 + 86_400_000),
      createdAt: t0,
      updatedAt: t0,
    },
  ]);

  const initial = makeInitialPosts(seedMode);
  await db.insert(posts).values(
    [...initial.values()].map((p) => ({
      id: p.id,
      userId: USER_ID[p.author],
      songIsrc: "JPP302300157",
      content: p.content,
      visibility: p.visibility,
      hiddenAt: p.hidden ? t0 : null,
      deletedAt: p.deleted ? t0 : null,
      createdAt: new Date(p.createdAt),
      updatedAt: t0,
    })),
  );
  const embPosts = [...initial.values()].filter((p) => p.hasEmbedding);
  if (embPosts.length > 0) {
    const vec = Array.from({ length: 256 }, () => 0.1);
    await db.insert(postEmbeddings).values(
      embPosts.map((p) => ({
        postId: p.id,
        embedding: vec,
        norm: 1.6,
        model: "test",
        createdAt: t0,
        updatedAt: t0,
      })),
    );
  }
}

async function readDbSnapshot(db: Database): Promise<{
  dbRows: ReadonlyArray<DbRowView>;
  sessionsEmptyForInactive: boolean;
}> {
  const allPosts = await db.select().from(posts);
  const allLikes = await db.select().from(likes);
  const allEmb = await db.select({ postId: postEmbeddings.postId }).from(postEmbeddings);
  const allUsers = await db.select().from(users);
  const allSessions = await db.select({ userId: sessions.userId }).from(sessions);

  const embSet = new Set(allEmb.map((e) => e.postId));
  const likeCountByPost = new Map<string, number>();
  for (const l of allLikes) {
    likeCountByPost.set(l.postId, (likeCountByPost.get(l.postId) ?? 0) + 1);
  }

  const dbRows: Array<DbRowView> = allPosts
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => ({
      id: p.id,
      visibility: p.visibility,
      likeCount: p.likeCount,
      actualLikes: likeCountByPost.get(p.id) ?? 0,
      updatedAtSame: p.deletedAt !== null ? null : p.updatedAt.getTime() === T0,
      hidden: p.hiddenAt !== null,
      deleted: p.deletedAt !== null,
      hasEmbedding: embSet.has(p.id),
    }));

  const inactiveIds = new Set(
    allUsers.filter((u) => u.suspendedAt !== null || u.deletedAt !== null).map((u) => u.id),
  );
  const sessionsEmptyForInactive = allSessions.every((s) => !inactiveIds.has(s.userId));

  return { dbRows, sessionsEmptyForInactive };
}

const postViewObs = (r: {
  id: string;
  content: string;
  createdAt: unknown;
  author: { publicId: string; name: string; image: string | null };
  song?: { isrc: string } | null;
  visibility: Visibility;
  likeCount: number;
  likedByMe: boolean;
}): PostViewSummary => ({
  id: r.id,
  content: r.content,
  createdAtMs: r.createdAt instanceof Date ? r.createdAt.getTime() : null,
  author: {
    publicId: r.author.publicId,
    name: r.author.name,
    image: r.author.image,
  },
  songIsrc: r.song?.isrc,
  visibility: r.visibility,
  likeCount: r.likeCount,
  likedByMe: r.likedByMe,
});

type SqlMeta = {
  maxSqlRows: number;
  sqlCols: ReadonlyArray<string> | null;
  authorSqlKeys: ReadonlyArray<string> | null;
  likeSqlKeys: ReadonlyArray<string> | null;
};

const keysOf = (v: unknown): Array<string> =>
  typeof v === "object" && v !== null
    ? Object.keys(v)
    : typeof v === "string"
      ? Object.keys(v)
      : [];

const isStringArrayOrNull = (v: unknown): v is ReadonlyArray<string> | null =>
  v === null || (Array.isArray(v) && v.every((x) => typeof x === "string"));

const readSqlMeta = (v: unknown): SqlMeta | undefined => {
  if (typeof v !== "object" || v === null) {
    return undefined;
  }
  if (!("maxSqlRows" in v) || typeof v.maxSqlRows !== "number") {
    return undefined;
  }
  if (!("sqlCols" in v) || !isStringArrayOrNull(v.sqlCols)) {
    return undefined;
  }
  if (!("authorSqlKeys" in v) || !isStringArrayOrNull(v.authorSqlKeys)) {
    return undefined;
  }
  if (!("likeSqlKeys" in v) || !isStringArrayOrNull(v.likeSqlKeys)) {
    return undefined;
  }
  return {
    maxSqlRows: v.maxSqlRows,
    sqlCols: v.sqlCols,
    authorSqlKeys: v.authorSqlKeys,
    likeSqlKeys: v.likeSqlKeys,
  };
};

/** An observed getPost result split into its SQL metadata and the remaining view fields. */
type ViewSeen = { sqlMeta: SqlMeta | undefined; viewOnly: object | undefined };

const splitViewSeen = (v: unknown): ViewSeen => {
  if (typeof v !== "object" || v === null) {
    return { sqlMeta: undefined, viewOnly: undefined };
  }
  const viewOnly = Object.fromEntries(Object.entries(v).filter(([key]) => key !== "sqlMeta"));
  return { sqlMeta: "sqlMeta" in v ? readSqlMeta(v.sqlMeta) : undefined, viewOnly };
};

/** An observed author listing: `posts` is left as observed so the check compares it exactly. */
type ListSeen = { posts: unknown; pages: unknown; sqlMeta: SqlMeta | undefined };

const readListSeen = (v: unknown): ListSeen =>
  typeof v === "object" && v !== null
    ? {
        posts: "posts" in v ? v.posts : undefined,
        pages: "pages" in v ? v.pages : undefined,
        sqlMeta: "sqlMeta" in v ? readSqlMeta(v.sqlMeta) : undefined,
      }
    : { posts: undefined, pages: undefined, sqlMeta: undefined };

async function withSqlMeta<T>(
  db: Database,
  run: () => Promise<T>,
): Promise<{ out: T; sqlMeta: SqlMeta }> {
  const client = db.$client;
  const origExec = client.execute.bind(client);
  let maxSqlRows = 0;
  let sqlCols: ReadonlyArray<string> | null = null;
  let authorSqlKeys: ReadonlyArray<string> | null = null;
  let likeSqlKeys: ReadonlyArray<string> | null = null;

  client.execute = async (stmt: InStatement) => {
    const res = await origExec(stmt);
    if (res.columns.includes("author") && res.columns.includes("likes")) {
      maxSqlRows = Math.max(maxSqlRows, res.rows.length);
      if (sqlCols === null) {
        sqlCols = [...res.columns].sort();
      }
      for (const row of res.rows) {
        if (authorSqlKeys === null && row.author !== undefined && row.author !== null) {
          const parsedAuthor: unknown =
            typeof row.author === "string" ? JSON.parse(row.author) : row.author;
          authorSqlKeys = keysOf(parsedAuthor).sort();
        }
        if (likeSqlKeys === null && row.likes !== undefined && row.likes !== null) {
          const parsedLikes: unknown =
            typeof row.likes === "string" ? JSON.parse(row.likes) : row.likes;
          if (Array.isArray(parsedLikes) && parsedLikes.length > 0) {
            const firstLike: unknown = parsedLikes[0];
            if (firstLike) {
              likeSqlKeys = keysOf(firstLike).sort();
            }
          }
        }
      }
    }
    return res;
  };

  try {
    const out = await run();
    return { out, sqlMeta: { maxSqlRows, sqlCols, authorSqlKeys, likeSqlKeys } };
  } finally {
    client.execute = origExec;
  }
}

function parseNextCursor(raw: string): { createdAt: Date; id: string } | null {
  const m = /^(\d+)_([a-z0-9]+)$/.exec(raw);
  if (!m) {
    return null;
  }
  const ms = Number(m[1]);
  if (!Number.isFinite(ms) || ms < 0 || ms > MAX_DATE_MS) {
    return null;
  }
  return { createdAt: new Date(ms), id: m[2] ?? "" };
}

async function traverseAuthorPosts(
  db: Database,
  author: UserNum,
  viewer: UserNum,
): Promise<
  { error: string } | { posts: ReadonlyArray<PostViewSummary>; pages: number; sqlMeta: SqlMeta }
> {
  const collected: Array<PostViewSummary> = [];
  let cursor: { createdAt: Date; id: string } | null = null;
  let pages = 0;
  const { out, sqlMeta } = await withSqlMeta(db, async () => {
    for (let i = 0; i < 10; i++) {
      pages += 1;
      const res = await listPostsByAuthor({
        db,
        publicId: PUBLIC_ID[author],
        viewerId: USER_ID[viewer],
        before: cursor,
      });
      if (res instanceof Error) {
        return { error: res.name };
      }
      for (const p of res.posts) {
        collected.push(postViewObs(p));
      }
      if (!res.nextCursor) {
        return { posts: collected, pages };
      }
      const next = parseNextCursor(res.nextCursor);
      if (!next) {
        return { error: "InvalidNextCursor" };
      }
      cursor = next;
    }
    return { error: "PaginationLimitExceeded" };
  });
  return "posts" in out && out.posts !== undefined
    ? { posts: out.posts, pages: out.pages, sqlMeta }
    : { error: out.error ?? "UnknownError" };
}

const formatErrorObs = (e: Error, targetPostId?: string) =>
  e.name === "PostNotFoundError" && targetPostId !== undefined
    ? { error: e.name, message: e.message.split(targetPostId).join("<id>") }
    : { error: e.name };

const causes = (e: unknown): Array<unknown> => {
  const out: Array<unknown> = [];
  let cur = e;
  for (let i = 0; i < 8 && cur !== undefined; i++) {
    out.push(cur);
    cur = cur instanceof Error ? cur.cause : undefined;
  }
  return out;
};

async function runFaultProbe(db: Database, faultOp: Exclude<FaultOp, "none">) {
  if (faultOp === "corruptGetPost" || faultOp === "corruptListPostsByAuthor") {
    await db.run(sql`update posts set created_at = 8640000000000001 where id = 'p00'`);
    let out: unknown;
    try {
      out =
        faultOp === "corruptGetPost"
          ? await getPost({ db, postId: "p00", viewerId: "u1" })
          : await listPostsByAuthor({
              db,
              publicId: PUBLIC_ID[1],
              viewerId: "u1",
              before: null,
            });
    } finally {
      await db.run(sql`update posts set created_at = ${T0} where id = 'p00'`);
    }
    const snap = await readDbSnapshot(db);
    return {
      error: out instanceof Error ? out.name : null,
      message: out instanceof Error ? out.message.split("p00").join("<id>") : null,
      reaches: true,
      dbRows: snap.dbRows,
    };
  }

  const dbError = new Error("injected database failure");
  const client = db.$client;
  const origExecute = client.execute.bind(client);
  const origBatch = client.batch.bind(client);
  client.execute = (_stmt: InStatement) => Promise.reject(dbError);
  client.batch = (_stmts: Array<InStatement>, _mode?: TransactionMode) => Promise.reject(dbError);
  let out: unknown;
  try {
    if (faultOp === "getPost") {
      out = await getPost({ db, postId: "p00", viewerId: "u1" });
    } else if (faultOp === "listPostsByAuthor") {
      out = await listPostsByAuthor({
        db,
        publicId: PUBLIC_ID[1],
        viewerId: "u1",
        before: null,
      });
    } else if (faultOp === "setLike") {
      out = await setLike({ db, userId: "u2", postId: "p00", liked: true });
    } else if (faultOp === "setPostVisibility") {
      out = await setPostVisibility({ db, postId: "p00", userId: "u1", visibility: "private" });
    } else {
      out = await deletePost({ db, postId: "p00", userId: "u1" });
    }
  } finally {
    client.execute = origExecute;
    client.batch = origBatch;
  }
  const snap = await readDbSnapshot(db);
  return {
    error: out instanceof Error ? out.name : null,
    message: null,
    reaches: out instanceof Error ? causes(out).includes(dbError) : false,
    dbRows: snap.dbRows,
  };
}

async function driverLifecycle(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  const db = await getResetDb();
  try {
    await seedDb(db, plan.seedMode);
    if (plan.faultOp !== "none") {
      observe("fault", await runFaultProbe(db, plan.faultOp));
    }
    for (const [i, a] of plan.actions.entries()) {
      let result: unknown;
      if (a.kind === "like") {
        const pid = postIdOf(a.post);
        const r = await setLike({ db, userId: USER_ID[a.user], postId: pid, liked: a.liked });
        result =
          r instanceof Error
            ? formatErrorObs(r, pid)
            : typeof r.likeCount === "number" && typeof r.likedByMe === "boolean"
              ? r
              : { badLikeResult: typeof r.likeCount };
      } else if (a.kind === "visibility") {
        const pid = postIdOf(a.post);
        const r = await setPostVisibility({
          db,
          postId: pid,
          userId: USER_ID[a.user],
          visibility: a.visibility,
        });
        result = r instanceof Error ? formatErrorObs(r, pid) : r;
      } else if (a.kind === "deletePost") {
        const pid = postIdOf(a.post);
        const r = await deletePost({ db, postId: pid, userId: USER_ID[a.user] });
        result = r instanceof Error ? formatErrorObs(r, pid) : { deleted: r };
      } else if (a.kind === "hidePost") {
        const pid = postIdOf(a.post);
        const r = await setPostHidden({ db, postId: pid, hidden: a.hidden });
        result = r instanceof Error ? formatErrorObs(r) : r;
      } else if (a.kind === "suspendUser") {
        const r = await setUserSuspended({
          db,
          adminId: "admin",
          publicId: PUBLIC_ID[a.user],
          suspended: a.suspended,
        });
        result = r instanceof Error ? formatErrorObs(r) : r;
      } else if (a.kind === "deleteAccount") {
        const r = await deleteAccount({
          db,
          cancelStripeSubscription: null,
          userId: USER_ID[a.user],
        });
        result = r instanceof Error ? formatErrorObs(r) : { deletedAccount: true };
      } else if (a.kind === "getPost") {
        const pid = postIdOf(a.post);
        const { out: r, sqlMeta } = await withSqlMeta(db, () =>
          getPost({ db, postId: pid, viewerId: USER_ID[a.viewer] }),
        );
        result = r instanceof Error ? formatErrorObs(r, pid) : { ...postViewObs(r), sqlMeta };
      } else {
        result = await traverseAuthorPosts(db, a.author, a.viewer);
      }

      const snap = await readDbSnapshot(db);
      observe(`step ${i}`, { result, ...snap });
    }

    for (const author of [1, 2] as const) {
      for (const viewer of [1, 2] as const) {
        observe(`final ${author}/${viewer}`, await traverseAuthorPosts(db, author, viewer));
      }
    }
  } catch (error) {
    observe("threw", error instanceof Error ? `${error.name}: ${error.message}` : String(error));
  }
}

// ---- Arbitraries ----
const userNum = fc.constantFrom<UserNum>(1, 2);
const postSlot = fc.constantFrom<PostSlot>(0, 1, 2, 3);
const actionArb: fc.Arbitrary<Action> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("like" as const),
      user: userNum,
      post: fc.constantFrom<PostSlot>(0, 1, 2),
      liked: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("visibility" as const),
      user: userNum,
      post: postSlot,
      visibility: fc.constantFrom<Visibility>("public", "private"),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("deletePost" as const),
      user: userNum,
      post: postSlot,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("hidePost" as const),
      post: fc.constantFrom<PostSlot>(0, 1, 2),
      hidden: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("suspendUser" as const),
      user: userNum,
      suspended: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("deleteAccount" as const),
      user: userNum,
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("getPost" as const),
      viewer: userNum,
      post: postSlot,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("listPosts" as const),
      author: userNum,
      viewer: userNum,
    }),
  },
);

const lifecycleHistories = (
  seedModeArb: fc.Arbitrary<SeedMode>,
  faultOpArb: fc.Arbitrary<FaultOp> = fc.constant<FaultOp>("none"),
) =>
  fc.record({
    seedMode: seedModeArb,
    faultOp: faultOpArb,
    actions: fc.array(actionArb, { minLength: 1, maxLength: 12 }),
  });

const traceAt = (trace: ReadonlyArray<Observation>, cp: string) =>
  trace.find((o) => o.checkpoint === cp);

const noThrew = (trace: ReadonlyArray<Observation>, law: string): Verdict | undefined => {
  const t = traceAt(trace, "threw");
  return t ? violation("threw", `call threw: ${String(t.value)}`, law) : undefined;
};

type StepSeen = {
  result: unknown;
  dbRows: ReadonlyArray<DbRowView>;
  sessionsEmptyForInactive: boolean;
};

const isDbRowView = (v: unknown): v is DbRowView =>
  typeof v === "object" &&
  v !== null &&
  "id" in v &&
  typeof v.id === "string" &&
  "visibility" in v &&
  (v.visibility === "public" || v.visibility === "private") &&
  "likeCount" in v &&
  typeof v.likeCount === "number" &&
  "actualLikes" in v &&
  typeof v.actualLikes === "number" &&
  "updatedAtSame" in v &&
  (v.updatedAtSame === null || typeof v.updatedAtSame === "boolean") &&
  "hidden" in v &&
  typeof v.hidden === "boolean" &&
  "deleted" in v &&
  typeof v.deleted === "boolean" &&
  "hasEmbedding" in v &&
  typeof v.hasEmbedding === "boolean";

const isDbRowViews = (v: unknown): v is ReadonlyArray<DbRowView> =>
  Array.isArray(v) && v.every(isDbRowView);

const asStepSeen = (v: unknown): StepSeen | undefined =>
  typeof v === "object" &&
  v !== null &&
  "result" in v &&
  "dbRows" in v &&
  isDbRowViews(v.dbRows) &&
  "sessionsEmptyForInactive" in v &&
  typeof v.sessionsEmptyForInactive === "boolean"
    ? { result: v.result, dbRows: v.dbRows, sessionsEmptyForInactive: v.sessionsEmptyForInactive }
    : undefined;

// ---- P1: Visibility and Pagination ----
const P1 = "P1 visibility and pagination";
const p1States = [
  "private post hidden from other",
  "liked post projection",
  "exact 20 single page",
  "multi-page with ties",
  "hidden post invisible to author",
  "suspended author invisible",
  "deleted account invisible",
] as const;

function reachedP1(
  plan: Plan,
  _trace: ReadonlyArray<Observation>,
  owed: ModelOutput,
): Array<string> {
  const out = new Set<string>();
  if (plan.seedMode === "exact20") {
    out.add("exact 20 single page");
  }
  if (plan.seedMode === "over20") {
    out.add("multi-page with ties");
  }
  for (const [i, a] of plan.actions.entries()) {
    const s = owed.steps[i];
    if (!s) {
      continue;
    }
    if (a.kind === "getPost") {
      const r = s.result;
      if ("error" in r && r.error === "PostNotFoundError") {
        const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
        if (row && !row.deleted && !row.hidden && row.visibility === "private") {
          out.add("private post hidden from other");
        }
        if (row && row.hidden) {
          out.add("hidden post invisible to author");
        }
      } else if ("likeCount" in r && r.likeCount > 0) {
        out.add("liked post projection");
      }
    }
    if (a.kind === "suspendUser" && a.suspended) {
      out.add("suspended author invisible");
    }
    if (a.kind === "deleteAccount") {
      out.add("deleted account invisible");
    }
  }
  return [...out];
}

oracleProperty({
  id: "posts-lifecycle/visibility-and-pagination",
  owns: [
    "src/posts/usecases/get-post.ts#getPost",
    "src/posts/usecases/list-posts-by-author.ts#listPostsByAuthor",
  ],
  law: {
    statement:
      "For every sequence of likes, visibility switches, deletes, admin hides, user suspensions, and account deletions, getPost returns the post iff it is active and public or viewed by its author, listPostsByAuthor traversal via nextCursor yields the author's visible posts in (createdAt desc, id desc) order with exact page count at 20 items, and SQL queries project only the public view columns with at most 21 rows per page.",
    authority: AUTHORITY,
    limits: "Mutations by suspended or deleted users are omitted.",
  },
  histories: {
    arbitrary: lifecycleHistories(fc.constantFrom<SeedMode>("small", "exact20", "over20")),
    states: [...p1States],
    runs: 15,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "private post hidden from other",
        enters: ["private post hidden from other"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "visibility", user: 1, post: 0, visibility: "private" },
            { kind: "getPost", viewer: 2, post: 0 },
            { kind: "getPost", viewer: 1, post: 0 },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "liked post projection",
        enters: ["liked post projection"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "getPost", viewer: 2, post: 0 },
            { kind: "listPosts", author: 1, viewer: 2 },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "exact 20 single page",
        enters: ["exact 20 single page"],
        build: (b): History => ({
          seedMode: "exact20",
          faultOp: "none",
          actions: [
            { kind: "listPosts", author: 1, viewer: 2 },
            { kind: "listPosts", author: 1, viewer: 1 },
            ...b.actions.slice(0, 10),
          ],
        }),
      },
      {
        name: "multi-page with ties",
        enters: ["multi-page with ties"],
        build: (b): History => ({
          seedMode: "over20",
          faultOp: "none",
          actions: [
            { kind: "listPosts", author: 1, viewer: 2 },
            { kind: "listPosts", author: 1, viewer: 1 },
            ...b.actions.slice(0, 10),
          ],
        }),
      },
      {
        name: "hidden post invisible to author",
        enters: ["hidden post invisible to author"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "hidePost", post: 0, hidden: true },
            { kind: "getPost", viewer: 1, post: 0 },
            { kind: "hidePost", post: 0, hidden: false },
            { kind: "getPost", viewer: 2, post: 0 },
            ...b.actions.slice(0, 8),
          ],
        }),
      },
      {
        name: "suspended author invisible",
        enters: ["suspended author invisible"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "suspendUser", user: 1, suspended: true },
            { kind: "getPost", viewer: 2, post: 0 },
            { kind: "listPosts", author: 1, viewer: 2 },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "deleted account invisible",
        enters: ["deleted account invisible"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "deleteAccount", user: 1 },
            { kind: "getPost", viewer: 2, post: 0 },
            { kind: "listPosts", author: 1, viewer: 2 },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
    ],
  },
  resolve: resolveLifecycle,
  reached: reachedP1,
  model: modelLifecycle,
  driver: driverLifecycle,
  check: (_plan, trace, owed): Verdict => {
    const t = noThrew(trace, P1);
    if (t) {
      return t;
    }
    for (const [i, step] of owed.steps.entries()) {
      const obs = traceAt(trace, `step ${i}`);
      const seen = asStepSeen(obs?.value);
      if (!seen) {
        return violation(`step ${i}`, "missing step observation", P1);
      }
      if (step.kind === "getPost") {
        const expected = step.result;
        if ("error" in expected) {
          const v = differs(`step ${i}`, P1, seen.result, expected);
          if (v) {
            return v;
          }
        } else {
          const { sqlMeta, viewOnly } = splitViewSeen(seen.result);
          const v = differs(`step ${i}`, P1, viewOnly, expected);
          if (v) {
            return v;
          }
          if (!sqlMeta) {
            return violation(`step ${i}`, "missing sqlMeta on getPost", P1);
          }
          const cv = differs(
            `step ${i}`,
            P1,
            sqlMeta.sqlCols,
            EXPECTED_SQL_COLS,
            "SQL columns mismatch",
          );
          if (cv) {
            return cv;
          }
          const av = differs(
            `step ${i}`,
            P1,
            sqlMeta.authorSqlKeys,
            EXPECTED_AUTHOR_SQL_KEYS,
            "SQL author keys mismatch",
          );
          if (av) {
            return av;
          }
          if (sqlMeta.likeSqlKeys !== null) {
            const lv = differs(
              `step ${i}`,
              P1,
              sqlMeta.likeSqlKeys,
              EXPECTED_LIKE_SQL_KEYS,
              "SQL likes keys mismatch",
            );
            if (lv) {
              return lv;
            }
          }
        }
      } else if (step.kind === "listPosts") {
        const res = readListSeen(seen.result);
        const expected = step.result;
        if (!("posts" in expected)) {
          return violation(`step ${i}`, "model owed no listing for listPosts", P1);
        }
        const v = differs(`step ${i}`, P1, res.posts, expected.posts);
        if (v) {
          return v;
        }
        const expectedPages = Math.max(1, Math.ceil(expected.posts.length / 20));
        const pv = differs(`step ${i}`, P1, res.pages, expectedPages, "page count mismatch");
        if (pv) {
          return pv;
        }
        if (res.sqlMeta) {
          if (res.sqlMeta.maxSqlRows > 21) {
            return violation(`step ${i}`, "listPosts SQL query exceeded PAGE_SIZE + 1", P1, {
              actual: res.sqlMeta.maxSqlRows,
              expected: "<= 21",
            });
          }
          if (expected.posts.length > 0) {
            const cv = differs(
              `step ${i}`,
              P1,
              res.sqlMeta.sqlCols,
              EXPECTED_SQL_COLS,
              "SQL columns mismatch",
            );
            if (cv) {
              return cv;
            }
            const av = differs(
              `step ${i}`,
              P1,
              res.sqlMeta.authorSqlKeys,
              EXPECTED_AUTHOR_SQL_KEYS,
              "SQL author keys mismatch",
            );
            if (av) {
              return av;
            }
            if (res.sqlMeta.likeSqlKeys !== null) {
              const lv = differs(
                `step ${i}`,
                P1,
                res.sqlMeta.likeSqlKeys,
                EXPECTED_LIKE_SQL_KEYS,
                "SQL likes keys mismatch",
              );
              if (lv) {
                return lv;
              }
            }
          }
        }
      }
    }
    for (const [key, expectedList] of Object.entries(owed.finalLists)) {
      const obs = traceAt(trace, `final ${key}`);
      const res = readListSeen(obs?.value);
      const v = differs(`final ${key}`, P1, res.posts, expectedList);
      if (v) {
        return v;
      }
      const expectedPages = Math.max(1, Math.ceil(expectedList.length / 20));
      const pv = differs(`final ${key}`, P1, res.pages, expectedPages, "final page count mismatch");
      if (pv) {
        return pv;
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "exposed private post",
      law: P1,
      history: { constructed: "private post hidden from other" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 1" && asStepSeen(o.value)
            ? {
                checkpoint: o.checkpoint,
                value: {
                  ...asStepSeen(o.value),
                  result: {
                    id: "p00",
                    content: "content p00",
                    createdAtMs: T0,
                    author: {
                      publicId: "u10000000001",
                      name: "User1",
                      image: null,
                    },
                    songIsrc: "JPP302300157",
                    visibility: "private",
                    likeCount: 0,
                    likedByMe: false,
                  },
                },
              }
            : o,
        ),
    },
  ],
});

// ---- P2: Likes & Count Integrity ----
const P2 = "P2 likes and count integrity";
const p2States = [
  "unlike on private post",
  "unlike on hidden post",
  "unlike on deleted post",
  "unlike on suspended author post",
  "idempotent like and unlike",
  "self-like on private post",
  "two users like then one unlikes",
] as const;

function reachedP2(
  plan: Plan,
  _trace: ReadonlyArray<Observation>,
  owed: ModelOutput,
): Array<string> {
  const out = new Set<string>();
  for (const [i, a] of plan.actions.entries()) {
    const s = owed.steps[i];
    if (!s) {
      continue;
    }
    if (a.kind === "like" && !a.liked) {
      const r = s.result;
      if ("error" in r && r.error === "PostNotFoundError") {
        const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
        if (row?.deleted) {
          out.add("unlike on deleted post");
        } else if (row?.hidden) {
          out.add("unlike on hidden post");
        } else if (row?.visibility === "private") {
          out.add("unlike on private post");
        } else if (row) {
          out.add("unlike on suspended author post");
        }
      } else if ("likeCount" in r && r.likeCount === 1) {
        out.add("two users like then one unlikes");
      }
    }
    if (a.kind === "like" && a.liked) {
      const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
      if (row?.visibility === "private" && !("error" in s.result)) {
        out.add("self-like on private post");
      }
    }
    const prev = plan.actions[i - 1];
    if (
      i > 0 &&
      a.kind === "like" &&
      prev?.kind === "like" &&
      prev.user === a.user &&
      prev.post === a.post &&
      prev.liked === a.liked
    ) {
      out.add("idempotent like and unlike");
    }
  }
  return [...out];
}

oracleProperty({
  id: "posts-lifecycle/likes",
  owns: ["src/posts/usecases/like-post.ts#setLike"],
  law: {
    statement:
      "For every sequence and every setLike call, visible posts update idempotently without changing updatedAt, invisible posts return PostNotFoundError without changing likes or posts.likeCount, and posts.likeCount always equals the actual likes row count.",
    authority: AUTHORITY,
    limits: "Mutations by suspended or deleted users are omitted; corrupt DB rows are excluded.",
  },
  histories: {
    arbitrary: lifecycleHistories(fc.constant<SeedMode>("small")),
    states: [...p2States],
    runs: 15,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "unlike on private post",
        enters: ["unlike on private post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "visibility", user: 1, post: 0, visibility: "private" },
            { kind: "like", user: 2, post: 0, liked: false },
            { kind: "visibility", user: 1, post: 0, visibility: "public" },
            { kind: "getPost", viewer: 2, post: 0 },
            ...b.actions.slice(0, 7),
          ],
        }),
      },
      {
        name: "unlike on hidden post",
        enters: ["unlike on hidden post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "hidePost", post: 0, hidden: true },
            { kind: "like", user: 2, post: 0, liked: false },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "unlike on deleted post",
        enters: ["unlike on deleted post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "deletePost", user: 1, post: 0 },
            { kind: "like", user: 2, post: 0, liked: false },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "unlike on suspended author post",
        enters: ["unlike on suspended author post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "suspendUser", user: 1, suspended: true },
            { kind: "like", user: 2, post: 0, liked: false },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "idempotent like and unlike",
        enters: ["idempotent like and unlike"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "like", user: 2, post: 0, liked: false },
            { kind: "like", user: 2, post: 0, liked: false },
            ...b.actions.slice(0, 8),
          ],
        }),
      },
      {
        name: "self-like on private post",
        enters: ["self-like on private post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "visibility", user: 1, post: 0, visibility: "private" },
            { kind: "like", user: 1, post: 0, liked: true },
            ...b.actions.slice(0, 10),
          ],
        }),
      },
      {
        name: "two users like then one unlikes",
        enters: ["two users like then one unlikes"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 1, post: 0, liked: true },
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "like", user: 2, post: 0, liked: false },
            { kind: "getPost", viewer: 1, post: 0 },
            ...b.actions.slice(0, 8),
          ],
        }),
      },
    ],
  },
  resolve: resolveLifecycle,
  reached: reachedP2,
  model: modelLifecycle,
  driver: driverLifecycle,
  check: (_plan, trace, owed): Verdict => {
    const t = noThrew(trace, P2);
    if (t) {
      return t;
    }
    for (const [i, step] of owed.steps.entries()) {
      const obs = traceAt(trace, `step ${i}`);
      const seen = asStepSeen(obs?.value);
      if (!seen) {
        return violation(`step ${i}`, "missing step observation", P2);
      }
      if (step.kind === "like") {
        const v = differs(`step ${i}`, P2, seen.result, step.result);
        if (v) {
          return v;
        }
      }
      for (const row of seen.dbRows) {
        const expRow = step.dbRows.find((r) => r.id === row.id);
        if (!expRow) {
          continue;
        }
        if (row.likeCount !== row.actualLikes) {
          return violation(`step ${i}`, "posts.likeCount diverges from likes rows", P2, {
            actual: { id: row.id, likeCount: row.likeCount, actualLikes: row.actualLikes },
            expected: { id: row.id, likeCount: expRow.likeCount, actualLikes: expRow.actualLikes },
          });
        }
        if (row.likeCount !== expRow.likeCount || row.actualLikes !== expRow.actualLikes) {
          return violation(`step ${i}`, "likes state diverges from model", P2, {
            actual: row,
            expected: expRow,
          });
        }
        if (!row.deleted && row.updatedAtSame === false) {
          return violation(`step ${i}`, "updatedAt changed without content edit", P2, {
            actual: row,
            expected: expRow,
          });
        }
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "wrong likeCount returned",
      law: P2,
      history: { constructed: "idempotent like and unlike" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 0" && asStepSeen(o.value)
            ? {
                checkpoint: o.checkpoint,
                value: { ...asStepSeen(o.value), result: { likeCount: 99, likedByMe: true } },
              }
            : o,
        ),
    },
  ],
});

// ---- P3: Author Mutations ----
const P3 = "P3 author mutations";
const p3States = [
  "visibility on hidden post",
  "delete hidden post then unhide",
  "other user visibility and delete",
  "delete twice",
  "unknown post id",
] as const;

function reachedP3(
  plan: Plan,
  _trace: ReadonlyArray<Observation>,
  owed: ModelOutput,
): Array<string> {
  const out = new Set<string>();
  for (const [i, a] of plan.actions.entries()) {
    const s = owed.steps[i];
    if (!s) {
      continue;
    }
    const err = "error" in s.result ? s.result.error : undefined;
    if ((a.kind === "visibility" || a.kind === "deletePost") && a.post === 3) {
      out.add("unknown post id");
    }
    if (
      (a.kind === "visibility" || a.kind === "deletePost") &&
      err === "PostNotFoundError" &&
      a.post !== 3
    ) {
      const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
      if (row && !row.deleted) {
        out.add("other user visibility and delete");
      } else if (row?.deleted) {
        out.add("delete twice");
      }
    }
    if (a.kind === "visibility" && !err) {
      const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
      if (row?.hidden) {
        out.add("visibility on hidden post");
      }
    }
    if (a.kind === "hidePost" && !a.hidden) {
      const row = s.dbRows.find((d) => d.id === postIdOf(a.post));
      if (row?.deleted) {
        out.add("delete hidden post then unhide");
      }
    }
  }
  return [...out];
}

oracleProperty({
  id: "posts-lifecycle/author-mutations",
  owns: [
    "src/posts/usecases/update-post-visibility.ts#setPostVisibility",
    "src/posts/usecases/delete-post.ts#deletePost",
  ],
  law: {
    statement:
      "For every setPostVisibility and deletePost call, only the author's non-deleted post is modified (preserving updatedAt and hiddenAt on visibility changes, and removing postEmbeddings on delete); all other targets return PostNotFoundError with no state change.",
    authority: AUTHORITY,
    limits: "Mutations by suspended or deleted users are omitted; corrupt DB rows are excluded.",
  },
  histories: {
    arbitrary: lifecycleHistories(fc.constant<SeedMode>("small")),
    states: [...p3States],
    runs: 15,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "visibility on hidden post",
        enters: ["visibility on hidden post"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "hidePost", post: 0, hidden: true },
            { kind: "visibility", user: 1, post: 0, visibility: "private" },
            { kind: "hidePost", post: 0, hidden: false },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "delete hidden post then unhide",
        enters: ["delete hidden post then unhide"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "hidePost", post: 0, hidden: true },
            { kind: "deletePost", user: 1, post: 0 },
            { kind: "hidePost", post: 0, hidden: false },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "other user visibility and delete",
        enters: ["other user visibility and delete"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "visibility", user: 2, post: 0, visibility: "private" },
            { kind: "deletePost", user: 2, post: 0 },
            ...b.actions.slice(0, 10),
          ],
        }),
      },
      {
        name: "delete twice",
        enters: ["delete twice"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "deletePost", user: 1, post: 0 },
            { kind: "deletePost", user: 1, post: 0 },
            { kind: "visibility", user: 1, post: 0, visibility: "private" },
            ...b.actions.slice(0, 9),
          ],
        }),
      },
      {
        name: "unknown post id",
        enters: ["unknown post id"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "visibility", user: 1, post: 3, visibility: "private" },
            { kind: "deletePost", user: 1, post: 3 },
            ...b.actions.slice(0, 10),
          ],
        }),
      },
    ],
  },
  resolve: resolveLifecycle,
  reached: reachedP3,
  model: modelLifecycle,
  driver: driverLifecycle,
  check: (_plan, trace, owed): Verdict => {
    const t = noThrew(trace, P3);
    if (t) {
      return t;
    }
    for (const [i, step] of owed.steps.entries()) {
      const obs = traceAt(trace, `step ${i}`);
      const seen = asStepSeen(obs?.value);
      if (!seen) {
        return violation(`step ${i}`, "missing step observation", P3);
      }
      if (
        step.kind === "visibility" ||
        step.kind === "deletePost" ||
        step.kind === "hidePost" ||
        step.kind === "suspendUser" ||
        step.kind === "deleteAccount"
      ) {
        const v = differs(`step ${i}`, P3, seen.result, step.result);
        if (v) {
          return v;
        }
      }
      const dbv = differs(`step ${i}`, P3, seen.dbRows, step.dbRows);
      if (dbv) {
        return dbv;
      }
      if (!seen.sessionsEmptyForInactive) {
        return violation(`step ${i}`, "inactive user retained active sessions", P3);
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "allowed non-owner visibility change",
      law: P3,
      history: { constructed: "other user visibility and delete" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 0" && asStepSeen(o.value)
            ? {
                checkpoint: o.checkpoint,
                value: { ...asStepSeen(o.value), result: { id: "p00", visibility: "private" } },
              }
            : o,
        ),
    },
  ],
});

// ---- P5: Errors as Values (No Throw, DB Faults & Corrupt Output) ----
const P5 = "P5 errors as values";

/** The fault observation's fields, each left as observed so the check compares what the driver saw. */
type FaultSeen = { error: unknown; message: unknown; reaches: unknown; dbRows: unknown };

const readFaultSeen = (v: unknown): FaultSeen | undefined =>
  typeof v === "object" && v !== null
    ? {
        error: "error" in v ? v.error : undefined,
        message: "message" in v ? v.message : undefined,
        reaches: "reaches" in v ? v.reaches : undefined,
        dbRows: "dbRows" in v ? v.dbRows : undefined,
      }
    : undefined;
const p5States = [
  "normal calls",
  "db failure on getPost",
  "db failure on listPostsByAuthor",
  "db failure on setLike",
  "db failure on setPostVisibility",
  "db failure on deletePost",
  "corrupt row on getPost",
  "corrupt row on listPostsByAuthor",
] as const;

const faultOpArb = fc.constantFrom<FaultOp>(
  "none",
  "getPost",
  "listPostsByAuthor",
  "setLike",
  "setPostVisibility",
  "deletePost",
  "corruptGetPost",
  "corruptListPostsByAuthor",
);

oracleProperty({
  id: "posts-lifecycle/errors-as-values",
  owns: [
    "src/posts/usecases/get-post.ts#getPost",
    "src/posts/usecases/list-posts-by-author.ts#listPostsByAuthor",
    "src/posts/usecases/like-post.ts#setLike",
    "src/posts/usecases/update-post-visibility.ts#setPostVisibility",
    "src/posts/usecases/delete-post.ts#deletePost",
  ],
  law: {
    statement:
      "For every sequence of valid post lifecycle calls, none of the use cases throws an exception or returns an unexpected database error; when a database statement fails, each use case returns PostQueryError whose cause chain holds that failure and leaves stored rows unchanged; when a stored row fails output validation, getPost and listPostsByAuthor return PostOutputError.",
    authority: AUTHORITY,
    limits: "Mutations by suspended or deleted users are omitted.",
  },
  histories: {
    arbitrary: lifecycleHistories(fc.constant<SeedMode>("small"), faultOpArb),
    states: [...p5States],
    runs: 15,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "normal calls",
        enters: ["normal calls"],
        build: (b): History => ({
          seedMode: "small",
          faultOp: "none",
          actions: [
            { kind: "like", user: 2, post: 0, liked: true },
            { kind: "getPost", viewer: 2, post: 0 },
            { kind: "deletePost", user: 1, post: 0 },
            { kind: "getPost", viewer: 1, post: 0 },
            ...b.actions.slice(0, 8),
          ],
        }),
      },
      {
        name: "db failure on getPost",
        enters: ["db failure on getPost"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "getPost" }),
      },
      {
        name: "db failure on listPostsByAuthor",
        enters: ["db failure on listPostsByAuthor"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "listPostsByAuthor" }),
      },
      {
        name: "db failure on setLike",
        enters: ["db failure on setLike"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "setLike" }),
      },
      {
        name: "db failure on setPostVisibility",
        enters: ["db failure on setPostVisibility"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "setPostVisibility" }),
      },
      {
        name: "db failure on deletePost",
        enters: ["db failure on deletePost"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "deletePost" }),
      },
      {
        name: "corrupt row on getPost",
        enters: ["corrupt row on getPost"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "corruptGetPost" }),
      },
      {
        name: "corrupt row on listPostsByAuthor",
        enters: ["corrupt row on listPostsByAuthor"],
        build: (b): History => ({ ...b, seedMode: "small", faultOp: "corruptListPostsByAuthor" }),
      },
    ],
  },
  resolve: resolveLifecycle,
  reached: (plan) =>
    plan.faultOp === "none"
      ? ["normal calls"]
      : plan.faultOp === "corruptGetPost"
        ? ["corrupt row on getPost"]
        : plan.faultOp === "corruptListPostsByAuthor"
          ? ["corrupt row on listPostsByAuthor"]
          : [`db failure on ${plan.faultOp}`],
  model: modelLifecycle,
  driver: driverLifecycle,
  check: (plan, trace, owed): Verdict => {
    const t = noThrew(trace, P5);
    if (t) {
      return t;
    }
    if (plan.faultOp !== "none") {
      const f = readFaultSeen(traceAt(trace, "fault")?.value);
      if (!f) {
        return violation("fault", "missing fault observation", P5);
      }
      if (plan.faultOp === "corruptGetPost" || plan.faultOp === "corruptListPostsByAuthor") {
        const ev = differs(
          "fault",
          P5,
          { error: f.error, message: f.message },
          {
            error: "PostOutputError",
            message: OUTPUT_ERROR_TEMPLATE,
          },
        );
        if (ev) {
          return ev;
        }
      } else {
        const ev = differs(
          "fault",
          P5,
          { error: f.error, reaches: f.reaches },
          {
            error: "PostQueryError",
            reaches: true,
          },
        );
        if (ev) {
          return ev;
        }
      }
      const dbv = differs("fault", P5, f.dbRows, owed.initialDbRows, "failed call mutated DB");
      if (dbv) {
        return dbv;
      }
    }
    for (const [i] of owed.steps.entries()) {
      const seen = asStepSeen(traceAt(trace, `step ${i}`)?.value);
      if (!seen) {
        return violation(`step ${i}`, "missing step observation", P5);
      }
      const res = seen.result;
      if (res && typeof res === "object" && "error" in res) {
        if (res.error !== "PostNotFoundError" && res.error !== "AdminTargetNotFoundError") {
          return violation(`step ${i}`, `unexpected error returned: ${String(res.error)}`, P5);
        }
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "unexpected PostQueryError on normal call",
      law: P5,
      history: { constructed: "normal calls" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 0" && asStepSeen(o.value)
            ? {
                checkpoint: o.checkpoint,
                value: { ...asStepSeen(o.value), result: { error: "PostQueryError" } },
              }
            : o,
        ),
    },
  ],
});
