/**
 * This oracle owns domain HTTP routes (`src/posts/routes.ts`, `src/users/routes.ts`,
 * `src/listening-logs/routes.ts`) and local similarity simulation (`src/posts/local-similar.ts`).
 */
import { createClient } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { artists, listeningLogs, postEmbeddings, posts, relations, songs, users } from "db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_INPUT_DIMENSIONS, EMBEDDING_MODEL } from "db/constants";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { Hono } from "hono";
import type { Env, ExecutionContext, Schema } from "hono";
import { vi } from "vite-plus/test";
import { z } from "zod";
import type { SessionUser } from "../../src/auth/session.ts";
import { EmbeddingTransformError } from "../../src/embeddings/errors.ts";
import type { Transform } from "../../src/embeddings/transform.ts";
import type { CatalogArtist, CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import {
  AppleArtistNotFoundError,
  AppleMusicRateLimitError,
  AppleSongNotFoundError,
  SongWithoutIsrcError,
} from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import { createRateLimit } from "../../src/lib/rate-limit/middleware.ts";
import type { RateLimits } from "../../src/lib/rate-limit/middleware.ts";
import { postViewOutput } from "../../src/posts/schemas.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/posts/routes.ts; apps/api/src/posts/local-similar.ts; apps/api/src/users/routes.ts; apps/api/src/listening-logs/routes.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: guard c.executionCtx in postsRoutes, normalize blank cf-connecting-ip to null, and trim/case-normalize/support [::1] in isLocalDatabaseUrl.";

const L_POSTS =
  "H5 postsRoutes handles create/search/get/similar/patch/delete/like, /search before /:id precedence, cf-connecting-ip trimming, optional ExecutionContext waitUntil, error status mapping, and local-similar simulation rules";
const L_USERS =
  "H6 usersRoutes handles GET/PATCH/DELETE /me, PUT /me/favorite-songs, PUT /me/favorite-artists, GET /users/:publicId, GET /users/:publicId/posts cursor forwarding, validation 400 with issues, and error status mapping";
const L_LOGS =
  "H7 listeningLogsRoutes handles GET / range validation, POST / 201 and Apple Music error status mapping, and DELETE /:id 204/404/500";

let sharedDbPromise: Promise<Database> | null = null;
async function getCleanDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  await db.$client.batch(
    [
      "DELETE FROM post_similar_cache_items",
      "DELETE FROM post_similar_caches",
      "DELETE FROM reports",
      "DELETE FROM post_ip_logs",
      "DELETE FROM post_embeddings",
      "DELETE FROM likes",
      "DELETE FROM listening_logs",
      "DELETE FROM posts",
      "DELETE FROM favorite_songs",
      "DELETE FROM favorite_artists",
      "DELETE FROM sessions",
      "DELETE FROM accounts",
      "DELETE FROM songs",
      "DELETE FROM artists",
      "DELETE FROM users",
    ],
    "write",
  );
  return db;
}

let unmigratedDbCache: Database | null = null;
function getBrokenDb(): Database {
  if (!unmigratedDbCache) {
    unmigratedDbCache = drizzle({ client: createClient({ url: ":memory:" }), relations });
  }
  return unmigratedDbCache;
}

function makeUser(overrides: Partial<SessionUser> = {}): SessionUser {
  const now = new Date("2026-12-08T00:00:00Z");
  return {
    id: "u1",
    name: "User 1",
    email: "u1@example.com",
    emailVerified: true,
    image: null,
    createdAt: now,
    updatedAt: now,
    publicId: "pub-u1",
    bio: null,
    suspendedAt: null,
    isAdmin: false,
    deletedAt: null,
    ...overrides,
  };
}

function makeRateLimits(overrides: Partial<RateLimits> = {}): RateLimits {
  const passBinding = { limit: async () => ({ success: true }) };
  return {
    WRITE_RATE_LIMIT: passBinding,
    LIKE_RATE_LIMIT: passBinding,
    READ_RATE_LIMIT: passBinding,
    DRAFT_ASSIST_RATE_LIMIT: passBinding,
    ...overrides,
  };
}

function mountWithUser<E extends Env, S extends Schema, B extends string>(
  user: SessionUser,
  basePath: string,
  routes: Hono<E, S, B>,
) {
  return new Hono<{ Variables: { user: SessionUser; session: unknown } }>()
    .use("*", async (c, next) => {
      c.set("user", user);
      c.set("session", { id: "s1", userId: user.id });
      await next();
    })
    .route(basePath, routes);
}

function captureErrors() {
  const errors: Array<unknown> = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args: Array<unknown>) => {
    errors.push(args[0]);
  });
  return {
    errors,
    restore() {
      spy.mockRestore();
    },
  };
}

const statusOf = (res: Response): number => (typeof res.status === "number" ? res.status : -1);

async function safeJson<T extends z.ZodType>(
  res: Response,
  schema: T,
): Promise<z.output<T> | null> {
  const ct = typeof res.headers?.get === "function" ? (res.headers.get("content-type") ?? "") : "";
  if (!ct.includes("application/json")) {
    return null;
  }
  const parsed = schema.safeParse(await res.json());
  return parsed.success ? parsed.data : null;
}

const errorBody = z.object({ error: z.unknown().optional() });
const idBody = z.object({ id: z.string().optional() });
const postsBody = z.object({ posts: z.array(z.unknown()).optional() });
const postIdsBody = z.object({ posts: z.array(z.object({ id: z.string() })).optional() });
const logIdsBody = z.object({ logs: z.array(z.object({ id: z.string() })).optional() });

async function readErrorText(res: Response): Promise<string | null> {
  const body = await safeJson(res, errorBody);
  return typeof body?.error === "string" && body.error.length > 0 ? body.error : null;
}

const INTERNAL_ERR = "処理に失敗しました。時間をおいて、もう一度試してください";
const SEARCH_UNAVAIL = "感想を探す機能は準備中です。時間をおいて、もう一度試してください";
const POST_SAVE_ERR = "投稿できませんでした。時間をおいて、もう一度試してください";
const LOG_SAVE_ERR = "記録を保存できませんでした。時間をおいて、もう一度試してください";

// =====================================================================
// Property H5: postsRoutes + local-similar.ts
// =====================================================================

const POSTS_CASES = [
  "createSearchGetSimilarMutateAndErrors",
  "localSimilarHelpersAndExecutionCtx",
] as const;

oracleProperty({
  id: "api/http-posts-routes-and-local-similar",
  owns: ["src/posts/routes.ts", "src/posts/local-similar.ts"],
  law: {
    statement:
      "postsRoutes enforces validation, Apple Music/embedding/DB error status codes, /search vs /:id precedence, normalized cf-connecting-ip, safe optional waitUntil, and local-similar detects local URLs across case/whitespace/[::1].",
    authority: AUTHORITY,
    limits: "Uses in-memory SQLite and stubbed ExecutionContext / FetchSong / Embedding.",
  },
  histories: {
    enumerated: POSTS_CASES.map((id) => ({ id })),
    states: [...POSTS_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof POSTS_CASES)[number] }) =>
    h.id === "localSimilarHelpersAndExecutionCtx"
      ? {
          urlMatrix: true,
          envLocalTrue: true,
          envLocalFalse: true,
          sim0Valid: true,
          sim0Timers: 0,
          sim1Ok: true,
          sim1TimersOk: true,
          resNoCtx: 201,
          resBlankIp: 500,
          resBlankIpErr: POST_SAVE_ERR,
          resNoIpHdr: 500,
          resNoIpHdrErr: POST_SAVE_ERR,
          trimmedIpSaved: true,
          withCtxRes: 201,
          waitedAfterCtx: 1,
          embeddedAfterCtx: 1,
          simPostRes: 201,
          waitedAfterSim: 1,
          simSearchRes: 200,
          simSearchCount: 1,
          simSimilarInc: 200,
          simSimilarExc: 200,
          hasIncCache: true,
          hasExcCache: true,
          simSimilar404: 404,
          simSimilar404HasErr: true,
          simSimilar500: 500,
          simSimilar500Err: INTERNAL_ERR,
          errorsLen: 3,
        }
      : {
          postBad: 400,
          post422NotFound: 422,
          post422NotFoundHasErr: true,
          post422NoIsrc: 422,
          post422NoIsrcHasErr: true,
          post503: 503,
          post503HasErr: true,
          post500: 500,
          post500Err: POST_SAVE_ERR,
          post201: 201,
          searchBad: 400,
          searchLoadErr: 503,
          searchLoadErrText: SEARCH_UNAVAIL,
          searchNoTf503: 503,
          searchNoTf503Text: SEARCH_UNAVAIL,
          searchOk: 200,
          searchOkArray: true,
          seenPianoEmbed: true,
          loadErrLoggedCount: 2,
          search500: 500,
          search500Err: INTERNAL_ERR,
          searchDb500: 500,
          searchDb500Err: INTERNAL_ERR,
          get200: 200,
          get404: 404,
          get404HasErr: true,
          get500: 500,
          get500Err: INTERNAL_ERR,
          simBad: 400,
          simLoad503: 503,
          simLoad503Err: SEARCH_UNAVAIL,
          sim503: 503,
          sim503Err: SEARCH_UNAVAIL,
          sim404: 404,
          sim404HasErr: true,
          sim200Exclude: 200,
          sim200ExcludeCount: 0,
          sim200Include: 200,
          sim200IncludeHasOther: true,
          sim500: 500,
          sim500Err: INTERNAL_ERR,
          patchBad: 400,
          patch404: 404,
          patch404HasErr: true,
          patch200: 200,
          patch200Visibility: "private",
          patch500: 500,
          patch500Err: INTERNAL_ERR,
          like200: 200,
          like200Liked: true,
          like404: 404,
          like404HasErr: true,
          like500: 500,
          like500Err: INTERNAL_ERR,
          unlike200: 200,
          unlike200Liked: false,
          unlike404: 404,
          unlike404HasErr: true,
          unlike500: 500,
          unlike500Err: INTERNAL_ERR,
          del404: 404,
          del404HasErr: true,
          del204: 204,
          del500: 500,
          del500Err: INTERNAL_ERR,
          errorsLen: 13,
        },
  driver: async (h: { id: (typeof POSTS_CASES)[number] }, observe) => {
    const cap = captureErrors();
    const origUrl = process.env.TURSO_DATABASE_URL;
    try {
      const [{ createPostsRoutes }, localMod] = await Promise.all([
        import("../../src/posts/routes.ts"),
        import("../../src/posts/local-similar.ts"),
      ]);
      const { isLocalDatabaseUrl, isLocalSimilarSimulationEnabled, simulateLocalSimilarPosts } =
        localMod;

      const db = await getCleanDb();
      await db.insert(users).values([
        { id: "u1", publicId: "pub-u1", email: "u1@ex.com", name: "User 1" },
        { id: "u2", publicId: "pub-u2", email: "u2@ex.com", name: "User 2" },
      ]);
      const sampleSong: CatalogSong = {
        appleSongId: "111",
        isrc: "JP0000000111",
        title: "Track A",
        artistName: "Artist A",
        albumName: "Album A",
        durationMs: 180_000,
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/s1",
        artistIds: [],
      };
      await db.insert(songs).values([{ ...sampleSong, fetchedAt: new Date() }]);
      await db.insert(posts).values({
        id: "search", // deliberately collides with /search if ordering is wrong!
        userId: "u2",
        songIsrc: sampleSong.isrc,
        content: "should not be returned by /search",
      });
      await db.insert(posts).values({
        id: "post-other",
        userId: "u2",
        songIsrc: sampleSong.isrc,
        content: "ambient piano at night",
      });
      // Give post-other a unit embedding so vector search can find it
      const vec = new Float32Array(EMBEDDING_DIMENSIONS);
      vec[0] = 1;
      await db.insert(postEmbeddings).values({
        postId: "post-other",
        model: EMBEDDING_MODEL,
        embedding: Array.from(vec),
        norm: 1,
      });

      if (h.id === "localSimilarHelpersAndExecutionCtx") {
        // 1) local-similar helpers
        const urlMatrix =
          isLocalDatabaseUrl(undefined) === false &&
          isLocalDatabaseUrl("") === false &&
          isLocalDatabaseUrl("   ") === false &&
          isLocalDatabaseUrl("file:local.db") === true &&
          isLocalDatabaseUrl("  FILE:./dev.db  ") === true &&
          isLocalDatabaseUrl("http://127.0.0.1:8080") === true &&
          isLocalDatabaseUrl("HTTP://LOCALHOST:3000/") === true &&
          isLocalDatabaseUrl("https://localhost") === true &&
          isLocalDatabaseUrl("http://[::1]:8080") === true &&
          isLocalDatabaseUrl("libsql://prod.turso.io") === false &&
          isLocalDatabaseUrl("https://example.com") === false;

        process.env.TURSO_DATABASE_URL = "http://localhost:8080";
        const envLocalTrue = isLocalSimilarSimulationEnabled();
        process.env.TURSO_DATABASE_URL = "https://prod.turso.io";
        const envLocalFalse = isLocalSimilarSimulationEnabled();

        const origSetTimeout = globalThis.setTimeout;
        const timerSpy = vi.spyOn(globalThis, "setTimeout");
        const delayArgs = (): Array<number | undefined> =>
          timerSpy.mock.calls.map((call) => call[1]);
        const timedOut = Symbol("timeout");
        let sim0: Awaited<ReturnType<typeof simulateLocalSimilarPosts>> = [];
        let sim1: Awaited<ReturnType<typeof simulateLocalSimilarPosts>> | typeof timedOut =
          timedOut;
        let sim0Timers = -1;
        let sim1Timers: Array<number | undefined> = [];
        try {
          sim0 = await simulateLocalSimilarPosts({ delayMs: 0 });
          sim0Timers = delayArgs().length;
          timerSpy.mockClear();
          sim1 = await Promise.race([
            simulateLocalSimilarPosts({ delayMs: 1 }),
            new Promise<typeof timedOut>((resolve) => {
              origSetTimeout(() => resolve(timedOut), 200);
            }),
          ]);
          sim1Timers = delayArgs();
        } finally {
          timerSpy.mockRestore();
        }

        // 2) executionCtx missing -> POST /api/posts still returns 201 without crashing!
        const embeddedPostIds: Array<string> = [];
        const noCtxRoutes = createPostsRoutes({
          db,
          fetchSong: async () => sampleSong,
          rateLimit: createRateLimit(makeRateLimits()),
          loadEmbedding: async () => {
            throw new Error("unused");
          },
          embedNewPost: async (post) => {
            embeddedPostIds.push(post.id);
          },
          localSimilar: {
            enabled: () => false,
            simulate: async () => sim0,
          },
        });
        const noCtxApp = mountWithUser(makeUser({ id: "u1" }), "/api/posts", noCtxRoutes);
        const resNoCtx = await noCtxApp.request("/api/posts", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "  203.0.113.5  " },
          body: JSON.stringify({
            content: "without executionCtx",
            songId: "111",
            isrc: sampleSong.isrc,
          }),
        });
        const noCtxBody = await safeJson(resNoCtx, idBody);

        // Blank cf-connecting-ip AND omitted cf-connecting-ip -> rejected (500 MissingIpAddressError)
        const resBlankIp = await noCtxApp.request("/api/posts", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "   " },
          body: JSON.stringify({
            content: "blank ip header",
            songId: "111",
            isrc: sampleSong.isrc,
          }),
        });
        const resBlankIpErr = await readErrorText(resBlankIp);
        const resNoIpHdr = await noCtxApp.request("/api/posts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            content: "missing ip header",
            songId: "111",
            isrc: sampleSong.isrc,
          }),
        });
        const resNoIpHdrErr = await readErrorText(resNoIpHdr);

        // Verify IP log stored trimmed IP for first post and no IP row for blank IP
        const ipRows = await db.query.postIpLogs.findMany();
        const trimmedIpSaved =
          noCtxBody?.id !== undefined &&
          ipRows.some((r) => r.postId === noCtxBody.id && r.ipAddress === "203.0.113.5") &&
          ipRows.every((r) => r.ipAddress !== "   " && r.ipAddress !== "");

        // 3) With ExecutionContext present: waitUntil runs when !enabled, skipped when enabled
        const waited: Array<Promise<unknown>> = [];
        const execCtx: ExecutionContext = {
          waitUntil: (p: Promise<unknown>) => {
            waited.push(p);
          },
          passThroughOnException: () => {},
          props: {},
        };
        const withCtxRes = await noCtxApp.fetch(
          new Request("http://localhost/api/posts", {
            method: "POST",
            headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.10" },
            body: JSON.stringify({ content: "with ctx", songId: "111", isrc: sampleSong.isrc }),
          }),
          {},
          execCtx,
        );
        await Promise.all(waited);
        const waitedAfterCtx = waited.length;
        const embeddedAfterCtx = embeddedPostIds.length;

        const simRoutes = createPostsRoutes({
          db,
          fetchSong: async () => sampleSong,
          rateLimit: createRateLimit(makeRateLimits()),
          loadEmbedding: async () => {
            throw new Error("should not call loadEmbedding in local mode");
          },
          embedNewPost: async (post) => {
            embeddedPostIds.push(`sim:${post.id}`);
          },
          localSimilar: {
            enabled: () => true,
            simulate: async () => [{ ...sim0[0], id: "post-other" }],
          },
        });
        const brokenSimRoutes = createPostsRoutes({
          db: getBrokenDb(),
          fetchSong: async () => sampleSong,
          rateLimit: createRateLimit(makeRateLimits()),
          loadEmbedding: async () => {
            throw new Error("unused");
          },
          embedNewPost: async () => {},
          localSimilar: {
            enabled: () => true,
            simulate: async () => sim0,
          },
        });
        const simApp = mountWithUser(makeUser({ id: "u1" }), "/api/posts", simRoutes);
        const brokenSimApp = mountWithUser(makeUser({ id: "u1" }), "/api/posts", brokenSimRoutes);
        const simPostRes = await simApp.fetch(
          new Request("http://localhost/api/posts", {
            method: "POST",
            headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.11" },
            body: JSON.stringify({ content: "sim post", songId: "111", isrc: sampleSong.isrc }),
          }),
          {},
          execCtx,
        );
        await Promise.all(waited);
        const waitedAfterSim = waited.length;
        const simSearchRes = await simApp.request("/api/posts/search?q=night");
        const simSearchBody = await safeJson(simSearchRes, postsBody);
        const simSimilarInc = await simApp.request(
          "/api/posts/post-other/similar?sameSong=include",
        );
        const simSimilarExc = await simApp.request(
          "/api/posts/post-other/similar?sameSong=exclude",
        );
        const simSimilar404 = await simApp.request("/api/posts/missing/similar");
        const simSimilar404Err = await readErrorText(simSimilar404);
        const simSimilar500 = await brokenSimApp.request("/api/posts/post-other/similar");
        const simSimilar500Err = await readErrorText(simSimilar500);
        const simCaches = await db.query.postSimilarCaches.findMany();

        observe("posts", {
          urlMatrix,
          envLocalTrue,
          envLocalFalse: !envLocalFalse,
          sim0Valid:
            sim0.length === 3 &&
            sim0.every((p) => p.likedByMe === false && postViewOutput.safeParse(p).success),
          sim0Timers,
          sim1Ok: sim1 !== timedOut && Array.isArray(sim1) && sim1.length === 3,
          sim1TimersOk: sim1Timers.length === 1 && sim1Timers[0] === 1,
          resNoCtx: statusOf(resNoCtx),
          resBlankIp: statusOf(resBlankIp),
          resBlankIpErr,
          resNoIpHdr: statusOf(resNoIpHdr),
          resNoIpHdrErr,
          trimmedIpSaved,
          withCtxRes: statusOf(withCtxRes),
          waitedAfterCtx,
          embeddedAfterCtx,
          simPostRes: statusOf(simPostRes),
          waitedAfterSim,
          simSearchRes: statusOf(simSearchRes),
          simSearchCount: simSearchBody?.posts?.length,
          simSimilarInc: statusOf(simSimilarInc),
          simSimilarExc: statusOf(simSimilarExc),
          hasIncCache: simCaches.some((c) => c.postId === "post-other" && c.includeSameSong === 1),
          hasExcCache: simCaches.some((c) => c.postId === "post-other" && c.includeSameSong === 0),
          simSimilar404: statusOf(simSimilar404),
          simSimilar404HasErr: simSimilar404Err !== null,
          simSimilar500: statusOf(simSimilar500),
          simSimilar500Err,
          errorsLen: cap.errors.length,
        });
        return;
      }

      // createSearchGetSimilarMutateAndErrors
      let fetchSongMode: "ok" | "notFound" | "noIsrc" | "rateLimit" = "ok";
      let embedLoadMode: "ok" | "unavailable" | "embedErr" | "noTransform" = "ok";
      const seenEmbedTexts: Array<Array<string>> = [];
      const unitInputVec = new Float32Array(EMBEDDING_INPUT_DIMENSIONS);
      unitInputVec[0] = 1;
      const validTransformA = new Float32Array(EMBEDDING_DIMENSIONS * EMBEDDING_INPUT_DIMENSIONS);
      validTransformA[0] = 1;
      const validTransform: Transform = {
        model: EMBEDDING_MODEL,
        a: validTransformA,
        b: new Float32Array(EMBEDDING_DIMENSIONS),
      };
      const makeRoutes = (targetDb: Database) =>
        createPostsRoutes({
          db: targetDb,
          fetchSong: async (songId) => {
            if (fetchSongMode === "notFound") {
              return new AppleSongNotFoundError({ songId });
            }
            if (fetchSongMode === "noIsrc") {
              return new SongWithoutIsrcError({ songId });
            }
            if (fetchSongMode === "rateLimit") {
              return new AppleMusicRateLimitError();
            }
            return sampleSong;
          },
          rateLimit: createRateLimit(makeRateLimits()),
          loadEmbedding: async () => {
            if (embedLoadMode === "unavailable") {
              return new EmbeddingTransformError({
                model: EMBEDDING_MODEL,
                cause: new Error("load-unavailable"),
              });
            }
            return {
              embed: async (texts) => {
                seenEmbedTexts.push(texts);
                if (embedLoadMode === "embedErr") {
                  return new (
                    await import("../../src/embeddings/errors.ts")
                  ).EmbeddingRequestError();
                }
                return [unitInputVec];
              },
              store: { put: async () => null, get: async () => new Map() },
              transform: embedLoadMode === "noTransform" ? null : validTransform,
            };
          },
          embedNewPost: async () => {},
          localSimilar: { enabled: () => false, simulate: async () => [] },
        });

      const app = mountWithUser(makeUser({ id: "u1" }), "/api/posts", makeRoutes(db));
      const brokenApp = mountWithUser(
        makeUser({ id: "u1" }),
        "/api/posts",
        makeRoutes(getBrokenDb()),
      );

      // POST / errors & validation
      const postBad = await app.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "", songId: "111", isrc: sampleSong.isrc }),
      });
      fetchSongMode = "notFound";
      const post422NotFound = await app.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "ok", songId: "999", isrc: "JP0000000999" }),
      });
      const post422NotFoundErr = await readErrorText(post422NotFound);
      fetchSongMode = "noIsrc";
      const post422NoIsrc = await app.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "ok", songId: "998", isrc: "JP0000000998" }),
      });
      const post422NoIsrcErr = await readErrorText(post422NoIsrc);
      fetchSongMode = "rateLimit";
      const post503 = await app.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "ok", songId: "997", isrc: "JP0000000997" }),
      });
      const post503Err = await readErrorText(post503);
      fetchSongMode = "ok";
      const post500 = await brokenApp.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "ok", songId: "111", isrc: sampleSong.isrc }),
      });
      const post500Err = await readErrorText(post500);
      const post201 = await app.request("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
        body: JSON.stringify({ content: "my post", songId: "111", isrc: sampleSong.isrc }),
      });
      const createdPost = await safeJson(post201, idBody);
      const createdPostId = createdPost?.id ?? "missing-created-post";
      if (createdPost?.id) {
        const outVec = new Float32Array(EMBEDDING_DIMENSIONS);
        outVec[0] = 1;
        await db.insert(postEmbeddings).values({
          postId: createdPost.id,
          model: EMBEDDING_MODEL,
          embedding: Array.from(outVec),
          norm: 1,
        });
      }

      // GET /search: must NOT hit /:id even though a post with id="search" exists!
      const searchBad = await app.request("/api/posts/search?q=");
      embedLoadMode = "unavailable";
      const searchLoadErr = await app.request("/api/posts/search?q=piano");
      const searchLoadErrText = await readErrorText(searchLoadErr);
      embedLoadMode = "noTransform";
      const searchNoTf503 = await app.request("/api/posts/search?q=piano");
      const searchNoTf503Text = await readErrorText(searchNoTf503);
      embedLoadMode = "ok";
      const searchOk = await app.request("/api/posts/search?q=piano");
      const searchOkBody = await safeJson(searchOk, postIdsBody);
      embedLoadMode = "embedErr";
      const search500 = await app.request("/api/posts/search?q=piano");
      const search500Err = await readErrorText(search500);
      embedLoadMode = "ok";
      const searchDb500 = await brokenApp.request("/api/posts/search?q=piano");
      const searchDb500Err = await readErrorText(searchDb500);

      // GET /:id: 200, 404, 500
      const get200 = await app.request(`/api/posts/${createdPostId}`);
      const get404 = await app.request("/api/posts/no-such-post");
      const get404Err = await readErrorText(get404);
      const get500 = await brokenApp.request("/api/posts/post-other");
      const get500Err = await readErrorText(get500);

      // GET /:id/similar: 400 validation, 404, 503 loadErr / noTransform, 200 include vs exclude, 500
      const simBad = await app.request(`/api/posts/${createdPostId}/similar?sameSong=bad`);
      embedLoadMode = "unavailable";
      const simLoad503 = await app.request(`/api/posts/${createdPostId}/similar`);
      const simLoad503Err = await readErrorText(simLoad503);
      embedLoadMode = "noTransform";
      const sim503 = await app.request(`/api/posts/${createdPostId}/similar`);
      const sim503Err = await readErrorText(sim503);
      embedLoadMode = "ok";
      const sim404 = await app.request("/api/posts/no-such-post/similar");
      const sim404Err = await readErrorText(sim404);
      const sim200Exclude = await app.request(
        `/api/posts/${createdPostId}/similar?sameSong=exclude`,
      );
      const sim200ExcludeBody = await safeJson(sim200Exclude, postIdsBody);
      const sim200Include = await app.request(
        `/api/posts/${createdPostId}/similar?sameSong=include`,
      );
      const sim200IncludeBody = await safeJson(sim200Include, postIdsBody);
      const sim500 = await brokenApp.request(`/api/posts/${createdPostId}/similar`);
      const sim500Err = await readErrorText(sim500);

      // PATCH /:id: 400, 404, 200, 500
      const patchBad = await app.request(`/api/posts/${createdPostId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: "invalid" }),
      });
      const patch404 = await app.request("/api/posts/no-such-post", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: "private" }),
      });
      const patch404Err = await readErrorText(patch404);
      const patch200 = await app.request(`/api/posts/${createdPostId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: "private" }),
      });
      const patch200Body = await safeJson(
        patch200,
        z.object({ visibility: z.string().optional() }),
      );
      const patch500 = await brokenApp.request(`/api/posts/${createdPostId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ visibility: "public" }),
      });
      const patch500Err = await readErrorText(patch500);

      // PUT / DELETE /:id/like: 200, 404, 500
      const like200 = await app.request("/api/posts/post-other/like", { method: "PUT" });
      const like200Body = await safeJson(like200, z.object({ likedByMe: z.boolean().optional() }));
      const like404 = await app.request("/api/posts/no-such-post/like", { method: "PUT" });
      const like404Err = await readErrorText(like404);
      const like500 = await brokenApp.request("/api/posts/post-other/like", { method: "PUT" });
      const like500Err = await readErrorText(like500);
      const unlike200 = await app.request("/api/posts/post-other/like", { method: "DELETE" });
      const unlike200Body = await safeJson(
        unlike200,
        z.object({ likedByMe: z.boolean().optional() }),
      );
      const unlike404 = await app.request("/api/posts/no-such-post/like", { method: "DELETE" });
      const unlike404Err = await readErrorText(unlike404);
      const unlike500 = await brokenApp.request("/api/posts/post-other/like", { method: "DELETE" });
      const unlike500Err = await readErrorText(unlike500);

      // DELETE /:id: 404, 204, 500
      const del404 = await app.request("/api/posts/no-such-post", { method: "DELETE" });
      const del404Err = await readErrorText(del404);
      const del204 = await app.request(`/api/posts/${createdPostId}`, { method: "DELETE" });
      const del500 = await brokenApp.request(`/api/posts/${createdPostId}`, { method: "DELETE" });
      const del500Err = await readErrorText(del500);

      observe("posts", {
        postBad: statusOf(postBad),
        post422NotFound: statusOf(post422NotFound),
        post422NotFoundHasErr: post422NotFoundErr !== null,
        post422NoIsrc: statusOf(post422NoIsrc),
        post422NoIsrcHasErr: post422NoIsrcErr !== null,
        post503: statusOf(post503),
        post503HasErr: post503Err !== null,
        post500: statusOf(post500),
        post500Err,
        post201: statusOf(post201),
        searchBad: statusOf(searchBad),
        searchLoadErr: statusOf(searchLoadErr),
        searchLoadErrText,
        searchNoTf503: statusOf(searchNoTf503),
        searchNoTf503Text,
        searchOk: statusOf(searchOk),
        searchOkArray: Array.isArray(searchOkBody?.posts),
        seenPianoEmbed: seenEmbedTexts.some((t) => t.length === 1 && t[0] === "piano"),
        loadErrLoggedCount: cap.errors.filter(
          (e) =>
            typeof e === "object" &&
            e !== null &&
            "name" in e &&
            e.name === "EmbeddingTransformError" &&
            "cause" in e &&
            typeof e.cause === "object" &&
            e.cause !== null &&
            "name" in e.cause &&
            e.cause.name === "Error" &&
            "message" in e.cause &&
            e.cause.message === "load-unavailable",
        ).length,
        search500: statusOf(search500),
        search500Err,
        searchDb500: statusOf(searchDb500),
        searchDb500Err,
        get200: statusOf(get200),
        get404: statusOf(get404),
        get404HasErr: get404Err !== null,
        get500: statusOf(get500),
        get500Err,
        simBad: statusOf(simBad),
        simLoad503: statusOf(simLoad503),
        simLoad503Err,
        sim503: statusOf(sim503),
        sim503Err,
        sim404: statusOf(sim404),
        sim404HasErr: sim404Err !== null,
        sim200Exclude: statusOf(sim200Exclude),
        sim200ExcludeCount: sim200ExcludeBody?.posts?.length ?? null,
        sim200Include: statusOf(sim200Include),
        sim200IncludeHasOther:
          sim200IncludeBody?.posts?.some((p) => p.id === "post-other") ?? false,
        sim500: statusOf(sim500),
        sim500Err,
        patchBad: statusOf(patchBad),
        patch404: statusOf(patch404),
        patch404HasErr: patch404Err !== null,
        patch200: statusOf(patch200),
        patch200Visibility: patch200Body?.visibility ?? null,
        patch500: statusOf(patch500),
        patch500Err,
        like200: statusOf(like200),
        like200Liked: like200Body?.likedByMe ?? null,
        like404: statusOf(like404),
        like404HasErr: like404Err !== null,
        like500: statusOf(like500),
        like500Err,
        unlike200: statusOf(unlike200),
        unlike200Liked: unlike200Body?.likedByMe ?? null,
        unlike404: statusOf(unlike404),
        unlike404HasErr: unlike404Err !== null,
        unlike500: statusOf(unlike500),
        unlike500Err,
        del404: statusOf(del404),
        del404HasErr: del404Err !== null,
        del204: statusOf(del204),
        del500: statusOf(del500),
        del500Err,
        errorsLen: cap.errors.length,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      if (origUrl === undefined) {
        delete process.env.TURSO_DATABASE_URL;
      } else {
        process.env.TURSO_DATABASE_URL = origUrl;
      }
      cap.restore();
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_POSTS);
    }
    const obs = trace.find((o) => o.checkpoint === "posts")?.value;
    if (!obs) {
      return violation("posts", "missing posts observation", L_POSTS);
    }
    return differs("posts", L_POSTS, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "postsRoutes throws when c.executionCtx is absent in Node/test requests",
      law: L_POSTS,
      history: { enumerated: "localSimilarHelpersAndExecutionCtx" },
      corrupt: () => [{ checkpoint: "posts", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property H6: usersRoutes
// =====================================================================

const USERS_CASES = ["meFavoritesAndProfiles"] as const;

oracleProperty({
  id: "api/http-users-routes",
  owns: ["src/users/routes.ts"],
  law: {
    statement:
      "usersRoutes enforces schema validation, favorite dedupe/Apple Music status mapping, cursor forwarding on /users/:publicId/posts, 404 on missing profile, 204 on account deletion, and 500 + logError on DB failure.",
    authority: AUTHORITY,
    limits: "Uses in-memory SQLite and stubbed fetchSong/fetchArtist.",
  },
  histories: {
    enumerated: USERS_CASES.map((id) => ({ id })),
    states: [...USERS_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    const cap = captureErrors();
    try {
      const { createUsersRoutes } = await import("../../src/users/routes.ts");
      const db = await getCleanDb();
      await db.insert(users).values([
        { id: "u1", publicId: "pub-u1", email: "u1@ex.com", name: "User 1" },
        { id: "u2", publicId: "pub-u2", email: "u2@ex.com", name: "User 2" },
      ]);
      const sampleSong: CatalogSong = {
        appleSongId: "s1",
        isrc: "JP0000000001",
        title: "S1",
        artistName: "A1",
        albumName: "Al1",
        durationMs: 120_000,
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/s1",
        artistIds: [],
      };
      const sampleArtist: CatalogArtist = {
        id: "art-1",
        name: "Artist 1",
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/a1",
      };
      await db.insert(songs).values([{ ...sampleSong, fetchedAt: new Date() }]);
      await db.insert(artists).values([
        {
          id: sampleArtist.id,
          name: sampleArtist.name,
          artworkUrl: sampleArtist.artworkUrl,
          url: sampleArtist.url,
          fetchedAt: new Date(),
        },
      ]);
      await db.insert(posts).values({
        id: "up1",
        userId: "u2",
        songIsrc: sampleSong.isrc,
        content: "hello",
        createdAt: new Date(1_700_000_000_000),
      });

      let songErr: "none" | "notFound" | "noIsrc" | "rate" = "none";
      let artistErr: "none" | "notFound" | "rate" = "none";
      const mkRoutes = (targetDb: Database) =>
        createUsersRoutes({
          db: targetDb,
          fetchSong: async (songId) => {
            if (songErr === "notFound") {
              return new AppleSongNotFoundError({ songId });
            }
            if (songErr === "noIsrc") {
              return new SongWithoutIsrcError({ songId });
            }
            if (songErr === "rate") {
              return new AppleMusicRateLimitError();
            }
            return sampleSong;
          },
          fetchArtist: async (artistId) => {
            if (artistErr === "notFound") {
              return new AppleArtistNotFoundError({ artistId });
            }
            if (artistErr === "rate") {
              return new AppleMusicRateLimitError();
            }
            return sampleArtist;
          },
          rateLimit: createRateLimit(makeRateLimits()),
          cancelStripeSubscription: null,
        });

      const app = mountWithUser(makeUser({ id: "u1" }), "/api", mkRoutes(db));
      const brokenApp = mountWithUser(makeUser({ id: "u1" }), "/api", mkRoutes(getBrokenDb()));

      // GET /me: 200 & 500
      const me200 = await app.request("/api/me");
      const me500 = await brokenApp.request("/api/me");
      const me500Err = await readErrorText(me500);

      // PATCH /me: 400, 200, 500
      const patchBad = await app.request("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const patch200 = await app.request("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Renamed", bio: "hello" }),
      });
      const patch500 = await brokenApp.request("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Renamed" }),
      });
      const patch500Err = await readErrorText(patch500);

      // PUT /me/favorite-songs: 400 validation, 400 duplicate, 422 notFound/noIsrc, 503 rate, 200 ok, 500 db
      const favSongBad = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ songId: "" }] }),
      });
      const favSongDup = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          items: [
            { songId: "s1", isrc: sampleSong.isrc },
            { songId: "s1", isrc: sampleSong.isrc },
          ],
        }),
      });
      const favSongDupErr = await readErrorText(favSongDup);
      songErr = "notFound";
      const favSong422NotFound = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ songId: "s-missing", isrc: "JP0000000999" }] }),
      });
      const favSong422NotFoundErr = await readErrorText(favSong422NotFound);
      songErr = "noIsrc";
      const favSong422NoIsrc = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ songId: "s-noisrc", isrc: "JP0000000998" }] }),
      });
      const favSong422NoIsrcErr = await readErrorText(favSong422NoIsrc);
      songErr = "rate";
      const favSong503 = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ songId: "s-rate", isrc: "JP0000000997" }] }),
      });
      const favSong503Err = await readErrorText(favSong503);
      songErr = "none";
      const favSong200 = await app.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ songId: "s1", isrc: sampleSong.isrc }] }),
      });
      const favSong500 = await brokenApp.request("/api/me/favorite-songs", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [] }),
      });
      const favSong500Err = await readErrorText(favSong500);

      // PUT /me/favorite-artists: 400 validation, 400 duplicate, 422 notFound, 503 rate, 200 ok, 500 db
      const favArtBad = await app.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ artistId: "" }] }),
      });
      const favArtDup = await app.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ artistId: "art-1" }, { artistId: "art-1" }] }),
      });
      const favArtDupErr = await readErrorText(favArtDup);
      artistErr = "notFound";
      const favArt422 = await app.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ artistId: "missing" }] }),
      });
      const favArt422Err = await readErrorText(favArt422);
      artistErr = "rate";
      const favArt503 = await app.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ artistId: "rate" }] }),
      });
      const favArt503Err = await readErrorText(favArt503);
      artistErr = "none";
      const favArt200 = await app.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [{ artistId: "art-1" }] }),
      });
      const favArt500 = await brokenApp.request("/api/me/favorite-artists", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: [] }),
      });
      const favArt500Err = await readErrorText(favArt500);

      // GET /users/:publicId: 200, 404, 500
      const prof200 = await app.request("/api/users/pub-u2");
      const prof404 = await app.request("/api/users/missing");
      const prof404Err = await readErrorText(prof404);
      const prof500 = await brokenApp.request("/api/users/pub-u2");
      const prof500Err = await readErrorText(prof500);

      // GET /users/:publicId/posts: 400 invalid cursor, 200 without cursor, 200 with cursor, 500
      const postsBadQ = await app.request("/api/users/pub-u2/posts?cursor=invalid");
      const posts200 = await app.request("/api/users/pub-u2/posts");
      const posts200Body = await safeJson(posts200, postIdsBody);
      const postsWithCursor = await app.request("/api/users/pub-u2/posts?cursor=1700000000000_up1");
      const postsWithCursorBody = await safeJson(postsWithCursor, postsBody);
      const posts500 = await brokenApp.request("/api/users/pub-u2/posts");
      const posts500Err = await readErrorText(posts500);

      // DELETE /me: 500 on broken DB, 204 on real DB
      const delMe500 = await brokenApp.request("/api/me", { method: "DELETE" });
      const delMe500Err = await readErrorText(delMe500);
      const delMe204 = await app.request("/api/me", { method: "DELETE" });

      observe("users", {
        ok:
          me200.status === 200 &&
          me500.status === 500 &&
          me500Err === INTERNAL_ERR &&
          patchBad.status === 400 &&
          patch200.status === 200 &&
          patch500.status === 500 &&
          patch500Err === INTERNAL_ERR &&
          favSongBad.status === 400 &&
          favSongDup.status === 400 &&
          favSongDupErr !== null &&
          favSong422NotFound.status === 422 &&
          favSong422NotFoundErr !== null &&
          favSong422NoIsrc.status === 422 &&
          favSong422NoIsrcErr !== null &&
          favSong503.status === 503 &&
          favSong503Err !== null &&
          favSong200.status === 200 &&
          favSong500.status === 500 &&
          favSong500Err === INTERNAL_ERR &&
          favArtBad.status === 400 &&
          favArtDup.status === 400 &&
          favArtDupErr !== null &&
          favArt422.status === 422 &&
          favArt422Err !== null &&
          favArt503.status === 503 &&
          favArt503Err !== null &&
          favArt200.status === 200 &&
          favArt500.status === 500 &&
          favArt500Err === INTERNAL_ERR &&
          prof200.status === 200 &&
          prof404.status === 404 &&
          prof404Err !== null &&
          prof500.status === 500 &&
          prof500Err === INTERNAL_ERR &&
          postsBadQ.status === 400 &&
          posts200.status === 200 &&
          posts200Body?.posts?.length === 1 &&
          postsWithCursor.status === 200 &&
          postsWithCursorBody?.posts?.length === 0 &&
          posts500.status === 500 &&
          posts500Err === INTERNAL_ERR &&
          delMe500.status === 500 &&
          delMe500Err === INTERNAL_ERR &&
          delMe204.status === 204 &&
          cap.errors.length === 7,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      cap.restore();
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_USERS);
    }
    const obs = trace.find((o) => o.checkpoint === "users")?.value;
    if (!obs) {
      return violation("users", "missing users observation", L_USERS);
    }
    return differs("users", L_USERS, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property H7: listeningLogsRoutes
// =====================================================================

const LOGS_CASES = ["listCreateAndDeleteLogs"] as const;

oracleProperty({
  id: "api/http-listening-logs-routes",
  owns: ["src/listening-logs/routes.ts"],
  law: {
    statement:
      "listeningLogsRoutes validates query/body dates and song fields, maps Apple Music errors (422/503), returns 201 on create and 204/404 on delete, and logs + returns 500 on DB failures.",
    authority: AUTHORITY,
    limits: "Uses in-memory SQLite and stubbed fetchSong.",
  },
  histories: {
    enumerated: LOGS_CASES.map((id) => ({ id })),
    states: [...LOGS_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    const cap = captureErrors();
    try {
      const { createListeningLogsRoutes } = await import("../../src/listening-logs/routes.ts");
      const db = await getCleanDb();
      await db.insert(users).values({
        id: "u1",
        publicId: "pub-u1",
        email: "u1@ex.com",
        name: "User 1",
      });
      const sampleSong: CatalogSong = {
        appleSongId: "s1",
        isrc: "JP0000000001",
        title: "S1",
        artistName: "A1",
        albumName: "Al1",
        durationMs: 120_000,
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/s1",
        artistIds: [],
      };
      await db.insert(songs).values([{ ...sampleSong, fetchedAt: new Date() }]);

      let songErr: "none" | "notFound" | "noIsrc" | "rate" = "none";
      const mkRoutes = (targetDb: Database) =>
        createListeningLogsRoutes({
          db: targetDb,
          fetchSong: async (songId) => {
            if (songErr === "notFound") {
              return new AppleSongNotFoundError({ songId });
            }
            if (songErr === "noIsrc") {
              return new SongWithoutIsrcError({ songId });
            }
            if (songErr === "rate") {
              return new AppleMusicRateLimitError();
            }
            return sampleSong;
          },
          rateLimit: createRateLimit(makeRateLimits()),
        });

      const app = mountWithUser(makeUser({ id: "u1" }), "/api/listening-logs", mkRoutes(db));
      const brokenApp = mountWithUser(
        makeUser({ id: "u1" }),
        "/api/listening-logs",
        mkRoutes(getBrokenDb()),
      );

      // GET /: 400 bad range, 500 broken db, 200 ok
      const listBad = await app.request("/api/listening-logs?from=2026-12-10&to=2026-12-01");
      const list500 = await brokenApp.request("/api/listening-logs?from=2026-12-01&to=2026-12-08");
      const list500Err = await readErrorText(list500);
      const listOkEmpty = await app.request("/api/listening-logs?from=2026-12-01&to=2026-12-08");

      // POST /: 400 invalid, 422 notFound/noIsrc, 503 rateLimit, 500 broken db, 201 created
      const createBad = await app.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s1", isrc: sampleSong.isrc, listenedOn: "bad-date" }),
      });
      songErr = "notFound";
      const create422NotFound = await app.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s-miss", isrc: "JP0000000999", listenedOn: "2026-12-05" }),
      });
      const create422NotFoundErr = await readErrorText(create422NotFound);
      songErr = "noIsrc";
      const create422NoIsrc = await app.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s-no", isrc: "JP0000000998", listenedOn: "2026-12-05" }),
      });
      const create422NoIsrcErr = await readErrorText(create422NoIsrc);
      songErr = "rate";
      const create503 = await app.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s-rate", isrc: "JP0000000997", listenedOn: "2026-12-05" }),
      });
      const create503Err = await readErrorText(create503);
      songErr = "none";
      const create500 = await brokenApp.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s1", isrc: sampleSong.isrc, listenedOn: "2026-12-05" }),
      });
      const create500Err = await readErrorText(create500);
      const create201 = await app.request("/api/listening-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songId: "s1", isrc: sampleSong.isrc, listenedOn: "2026-12-05" }),
      });
      const createdBody = await safeJson(create201, idBody);
      const createdId = createdBody?.id ?? "missing-created-id";

      const listOkFilled = await app.request("/api/listening-logs?from=2026-12-01&to=2026-12-08");
      const listOkBody = await safeJson(listOkFilled, logIdsBody);

      // DELETE /:id: 404, 500, 204
      const del404 = await app.request("/api/listening-logs/missing", { method: "DELETE" });
      const del404Err = await readErrorText(del404);
      const del500 = await brokenApp.request(`/api/listening-logs/${createdId}`, {
        method: "DELETE",
      });
      const del500Err = await readErrorText(del500);
      const del204 = await app.request(`/api/listening-logs/${createdId}`, {
        method: "DELETE",
      });
      const remaining = await db.select().from(listeningLogs).where(eq(listeningLogs.userId, "u1"));

      observe("logs", {
        ok:
          listBad.status === 400 &&
          list500.status === 500 &&
          list500Err === INTERNAL_ERR &&
          listOkEmpty.status === 200 &&
          createBad.status === 400 &&
          create422NotFound.status === 422 &&
          create422NotFoundErr !== null &&
          create422NoIsrc.status === 422 &&
          create422NoIsrcErr !== null &&
          create503.status === 503 &&
          create503Err !== null &&
          create500.status === 500 &&
          create500Err === LOG_SAVE_ERR &&
          create201.status === 201 &&
          listOkFilled.status === 200 &&
          listOkBody?.logs?.length === 1 &&
          del404.status === 404 &&
          del404Err !== null &&
          del500.status === 500 &&
          del500Err === INTERNAL_ERR &&
          del204.status === 204 &&
          remaining.length === 0 &&
          cap.errors.length === 3,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      cap.restore();
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_LOGS);
    }
    const obs = trace.find((o) => o.checkpoint === "logs")?.value;
    if (!obs) {
      return violation("logs", "missing logs observation", L_LOGS);
    }
    return differs("logs", L_LOGS, obs, owed) ?? pass;
  },
});
