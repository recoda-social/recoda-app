/**
 * This oracle owns API HTTP middleware and core routes:
 * - `src/auth/session.ts` (`createSessionMiddleware`, `requireAuth`)
 * - `src/admin/middleware.ts` (`createRequireAdmin`)
 * - `src/lib/rate-limit/middleware.ts` (`checkRateLimit`, `createRateLimit`)
 * - `src/app.ts` (`createApp`, `createScheduledHandler`)
 * - `src/admin/routes.ts` (`createAdminRoutes`)
 * - `src/reports/routes.ts` (`createReportsRoutes`)
 * - `src/songs/routes.ts` (`createMusicRoutes`)
 * - `src/draft-assist/routes.ts` (`createDraftAssistRoutes`)
 */
import { createClient } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { postSimilarCaches, posts, relations, reports, sessions, songs, users } from "db";
import { drizzle } from "drizzle-orm/libsql";
import { Hono } from "hono";
import type { ExecutionContext } from "hono";
import { HTTPException } from "hono/http-exception";
import { vi } from "vite-plus/test";
import type { SessionEnv, SessionLookup, SessionUser } from "../../src/auth/session.ts";
import type { ApiDeps } from "../../src/app.ts";
import { DecisionModelConfigError } from "../../src/draft-assist/errors.ts";
import type { DecisionModelAdapter } from "../../src/draft-assist/adapter.ts";
import { CLEF_FLASH_MODEL_VERSION } from "../../src/draft-assist/adapter.ts";
import { DeveloperTokenError } from "../../src/lib/apple-music/errors.ts";
import type { CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import {
  AppleArtistNotFoundError,
  AppleSongNotFoundError,
} from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import type { RateLimits } from "../../src/lib/rate-limit/middleware.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/auth/session.ts; apps/api/src/admin/middleware.ts; apps/api/src/lib/rate-limit/middleware.ts; " +
  "apps/api/src/app.ts; apps/api/src/admin/routes.ts; apps/api/src/reports/routes.ts; " +
  "apps/api/src/songs/routes.ts; apps/api/src/draft-assist/routes.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: fail-closed JSON 500 on session lookup failure, global JSON 400/500/404 in app.ts, and malformed JSON fail-open in draft-assist/routes.ts.";

const L_SESSION =
  "H1 sessionMiddleware populates active user/session, treats null/suspended/deleted as null (401 on requireAuth), logs & returns JSON 500 on session lookup rejection, and /api/auth/* bypasses sessionMiddleware";
const L_GUARD =
  "H2 requireAdmin enforces DB isAdmin (403 non-admin, 500 + logError on DB failure) and rateLimit enforces limiter decision (429 when blocked, fail-open + logWarning on binding rejection)";
const L_APP =
  "H3 createApp mounts global JSON onError (400 malformed JSON, 500 + logError on throws) and /api/* JSON 404 notFound, and createScheduledHandler purges expired rows with logInfo/logError";
const L_CORE =
  "H4 adminRoutes, reportsRoutes, musicRoutes, and draftAssistRoutes enforce schemas, domain status mapping, headers, logging, and fail-open behavior including malformed JSON";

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

function makeSessionRecord(user: SessionUser) {
  const now = new Date("2026-12-08T00:00:00Z");
  return {
    user,
    session: {
      id: "sess-1",
      token: "tok-1",
      userId: user.id,
      expiresAt: new Date("2026-12-09T00:00:00Z"),
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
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

function makeBaseDeps(db: Database, overrides: Partial<ApiDeps> = {}): ApiDeps {
  const song: CatalogSong = {
    appleSongId: "123",
    isrc: "JPAB00000001",
    title: "Song",
    artistName: "Artist",
    albumName: "Album",
    durationMs: 180_000,
    artworkUrl: "https://example.com/{w}x{h}.jpg",
    url: "https://music.apple.com/jp/song/123",
    artistIds: [],
  };
  return {
    db,
    auth: {
      handler: async () => new Response(JSON.stringify({ authHandled: true }), { status: 200 }),
      getSession: async () => makeSessionRecord(makeUser()),
    },
    rateLimits: makeRateLimits(),
    appleMusic: {
      getDeveloperToken: async () => ({ token: "dev-tok", expiresAt: 999_999 }),
      fetchSong: async () => song,
      fetchArtist: async () => new AppleArtistNotFoundError({ artistId: "x" }),
    },
    embeddings: {
      loadEmbedding: async () => ({
        embed: async () => [],
        store: { put: async () => null, get: async () => new Map() },
        transform: null,
      }),
      embedNewPost: async () => {},
    },
    draftAssist: {
      getDecisionAdapter: (): DecisionModelAdapter => ({
        modelVersion: "test-model",
        evaluate: async () => ({
          modelVersion: "test-model",
          toneType: { choice: "abstract_only", confidence: 0.9 },
          elements: { space: 0, time: 0, sound: 0, memory: 0, emotion: 0 },
          concreteDetail: 0.2,
        }),
      }),
    },
    localSimilar: {
      enabled: () => false,
      simulate: async () => [],
    },
    assets: {
      fetch: async () =>
        new Response("<html><head><title>Recoda</title></head><body></body></html>", {
          headers: { "content-type": "text/html" },
        }),
    },
    ...overrides,
  };
}

function captureConsole() {
  const errors: Array<unknown> = [];
  const warns: Array<Array<unknown>> = [];
  const logs: Array<Array<unknown>> = [];
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: Array<unknown>) => {
    errors.push(args[0]);
  });
  const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args: Array<unknown>) => {
    warns.push(args);
  });
  const logSpy = vi.spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
    logs.push(args);
  });
  return {
    errors,
    warns,
    logs,
    restore() {
      errorSpy.mockRestore();
      warnSpy.mockRestore();
      logSpy.mockRestore();
    },
  };
}

/** The shapes a property read from parsed JSON or a logged value can take. */
type Probed = string | number | boolean | object | null | undefined;

function toProbed(value: unknown): Probed {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "object" ||
    value === undefined
  ) {
    return value;
  }
  return undefined;
}

/** Reads `key` from an object-like value, or undefined when the value has no such property. */
function prop(value: unknown, key: string): Probed {
  if (typeof value !== "object" || value === null || !(key in value)) {
    return undefined;
  }
  const field: unknown = Object.getOwnPropertyDescriptor(value, key)?.value;
  return toProbed(field);
}

function stringProp(value: unknown, key: string): string | undefined {
  const field = prop(value, key);
  return typeof field === "string" ? field : undefined;
}

function firstItem(value: unknown): Probed {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const first: unknown = value[0];
  return toProbed(first);
}

// =====================================================================
// Property H1: sessionMiddleware + requireAuth
// =====================================================================

const SESSION_CASES = [
  "activeUserPasses",
  "anonymousSuspendedDeletedBlocked",
  "lookupErrorReturnsJson500",
] as const;

oracleProperty({
  id: "api/http-session-middleware",
  owns: ["src/auth/session.ts"],
  law: {
    statement:
      "sessionMiddleware forwards headers to getSession, admits active users, nullifies missing/suspended/deleted sessions (producing 401 JSON via requireAuth), and logs + returns 500 JSON when getSession rejects.",
    authority: AUTHORITY,
    limits: "Uses standalone Hono app with stubbed SessionLookup.",
  },
  histories: {
    enumerated: SESSION_CASES.map((id) => ({ id })),
    states: [...SESSION_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof SESSION_CASES)[number] }, observe) => {
    const cap = captureConsole();
    try {
      const { createSessionMiddleware, requireAuth } = await import("../../src/auth/session.ts");
      let seenHeader: string | null = null;
      const runWithLookup = (getSession: SessionLookup) => {
        const app = new Hono<SessionEnv>()
          .use("/api/*", createSessionMiddleware({ getSession }))
          .get("/api/private", requireAuth, (c) =>
            c.json({ userId: c.get("user").id, sessionId: c.get("session").id }),
          );
        return app.request("/api/private", { headers: { "x-session-probe": "probe-val" } });
      };

      if (h.id === "activeUserPasses") {
        const res = await runWithLookup(async ({ headers }) => {
          seenHeader = headers.get("x-session-probe");
          return makeSessionRecord(makeUser({ id: "u-active" }));
        });
        const body: unknown = await res.json();
        observe("session", {
          ok:
            res.status === 200 &&
            seenHeader === "probe-val" &&
            prop(body, "userId") === "u-active" &&
            prop(body, "sessionId") === "sess-1",
        });
        return;
      }

      if (h.id === "anonymousSuspendedDeletedBlocked") {
        const rNull = await runWithLookup(async () => null);
        const rSusp = await runWithLookup(async () =>
          makeSessionRecord(makeUser({ suspendedAt: new Date("2026-12-01T00:00:00Z") })),
        );
        const rDel = await runWithLookup(async () =>
          makeSessionRecord(makeUser({ deletedAt: new Date("2026-12-01T00:00:00Z") })),
        );
        const bNull: unknown = await rNull.json();
        const bSusp: unknown = await rSusp.json();
        const bDel: unknown = await rDel.json();
        observe("session", {
          ok:
            rNull.status === 401 &&
            prop(bNull, "error") === "unauthorized" &&
            rSusp.status === 401 &&
            prop(bSusp, "error") === "unauthorized" &&
            rDel.status === 401 &&
            prop(bDel, "error") === "unauthorized",
        });
        return;
      }

      // lookupErrorReturnsJson500
      const res = await runWithLookup(async () => {
        throw new Error("auth backend down");
      });
      const ct = res.headers.get("content-type") ?? "";
      const body: unknown = ct.includes("application/json") ? await res.json() : null;
      observe("session", {
        ok:
          res.status === 500 &&
          ct.includes("application/json") &&
          (stringProp(body, "error") ?? "").length > 0 &&
          cap.errors.length === 1 &&
          prop(prop(cap.errors[0], "cause"), "message") === "auth backend down",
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
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_SESSION);
    }
    const obs = trace.find((o) => o.checkpoint === "session")?.value;
    if (!obs) {
      return violation("session", "missing session observation", L_SESSION);
    }
    return differs("session", L_SESSION, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "sessionMiddleware throws unhandled error producing text/plain 500 without logError",
      law: L_SESSION,
      history: { enumerated: "lookupErrorReturnsJson500" },
      corrupt: () => [{ checkpoint: "session", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property H2: requireAdmin + rateLimit middleware
// =====================================================================

const GUARD_CASES = ["adminAllowedForbiddenAndDbError", "rateLimitAllowBlockAndFailOpen"] as const;

oracleProperty({
  id: "api/http-guards-middleware",
  owns: ["src/admin/middleware.ts", "src/lib/rate-limit/middleware.ts"],
  law: {
    statement:
      "requireAdmin checks live DB isAdmin (returning 200/403/500 + logError), and rateLimit checks rateLimits[limiter] for user.id (allowing on success, 429 JSON on !success, and fail-open + logWarning on binding error).",
    authority: AUTHORITY,
    limits: "Uses in-memory LibSQL and unmigrated DB for DB failure paths.",
  },
  histories: {
    enumerated: GUARD_CASES.map((id) => ({ id })),
    states: [...GUARD_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof GUARD_CASES)[number] }, observe) => {
    const cap = captureConsole();
    try {
      const [{ createRequireAdmin }, { createRateLimit }] = await Promise.all([
        import("../../src/admin/middleware.ts"),
        import("../../src/lib/rate-limit/middleware.ts"),
      ]);

      if (h.id === "adminAllowedForbiddenAndDbError") {
        const db = await getCleanDb();
        await db.insert(users).values([
          { id: "admin1", publicId: "p-a1", email: "a1@ex.com", name: "A1", isAdmin: true },
          { id: "user1", publicId: "p-u1", email: "u1@ex.com", name: "U1", isAdmin: false },
        ]);

        const mkAdminApp = (targetDb: Database, userId: string) =>
          new Hono<{ Variables: { user: SessionUser } }>()
            .use("*", async (c, next) => {
              c.set("user", makeUser({ id: userId }));
              await next();
            })
            .get("/admin", createRequireAdmin({ db: targetDb }), (c) => c.json({ ok: true }));

        const okRes = await mkAdminApp(db, "admin1").request("/admin");
        const denyRes = await mkAdminApp(db, "user1").request("/admin");
        const denyBody: unknown = await denyRes.json();
        const missingRes = await mkAdminApp(db, "missing").request("/admin");
        const dbErrRes = await mkAdminApp(getBrokenDb(), "admin1").request("/admin");
        const dbErrBody: unknown = await dbErrRes.json();

        observe("guard", {
          ok:
            okRes.status === 200 &&
            denyRes.status === 403 &&
            prop(denyBody, "error") === "管理者だけが使えます" &&
            missingRes.status === 403 &&
            dbErrRes.status === 500 &&
            prop(dbErrBody, "error") === "管理者かどうかを確かめられませんでした" &&
            cap.errors.length === 1,
        });
        return;
      }

      // rateLimitAllowBlockAndFailOpen
      const seenKeys: Array<string> = [];
      const mkRateApp = (rl: RateLimits, limiter: keyof RateLimits) => {
        const rateLimit = createRateLimit(rl);
        return new Hono<{ Variables: { user: SessionUser } }>()
          .use("*", async (c, next) => {
            c.set("user", makeUser({ id: "u-rl" }));
            await next();
          })
          .get("/act", rateLimit(limiter), (c) => c.json({ ok: true }));
      };

      const passRes = await mkRateApp(
        makeRateLimits({
          WRITE_RATE_LIMIT: {
            limit: async ({ key }) => {
              seenKeys.push(`w:${key}`);
              return { success: true };
            },
          },
        }),
        "WRITE_RATE_LIMIT",
      ).request("/act");

      const blockRes = await mkRateApp(
        makeRateLimits({
          READ_RATE_LIMIT: {
            limit: async ({ key }) => {
              seenKeys.push(`r:${key}`);
              return { success: false };
            },
          },
        }),
        "READ_RATE_LIMIT",
      ).request("/act");
      const blockBody: unknown = await blockRes.json();

      const failOpenRes = await mkRateApp(
        makeRateLimits({
          LIKE_RATE_LIMIT: {
            limit: async () => {
              throw new Error("limiter outage");
            },
          },
        }),
        "LIKE_RATE_LIMIT",
      ).request("/act");

      observe("guard", {
        ok:
          passRes.status === 200 &&
          seenKeys.join(",") === "w:u-rl,r:u-rl" &&
          blockRes.status === 429 &&
          prop(blockBody, "error") ===
            "操作が多すぎます。1 分ほど待ってから、もう一度試してください" &&
          failOpenRes.status === 200 &&
          cap.warns.length === 1 &&
          String(cap.warns[0]?.[0]).includes("LIKE_RATE_LIMIT") &&
          prop(cap.warns[0]?.[1], "message") === "limiter outage",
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
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_GUARD);
    }
    const obs = trace.find((o) => o.checkpoint === "guard")?.value;
    if (!obs) {
      return violation("guard", "missing guard observation", L_GUARD);
    }
    return differs("guard", L_GUARD, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property H3: createApp (routing, global onError, notFound) + createScheduledHandler
// =====================================================================

const APP_CASES = [
  "authBypassMalformedJsonUnknownErrorAndNotFound",
  "scheduledHandlerPurgesAndLogs",
] as const;

oracleProperty({
  id: "api/http-app-wiring-and-cron",
  owns: ["src/app.ts"],
  law: {
    statement:
      "createApp routes /api/auth/* without calling sessionMiddleware, converts HTTPException(400) to JSON 400 and unexpected throws to JSON 500 + logError, returns JSON 404 on unknown paths, and createScheduledHandler runs purgeExpired with logInfo/logError.",
    authority: AUTHORITY,
    limits: "Uses in-memory DB and stubbed dependencies.",
  },
  histories: {
    enumerated: APP_CASES.map((id) => ({ id })),
    states: [...APP_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof APP_CASES)[number] }) =>
    h.id === "authBypassMalformedJsonUnknownErrorAndNotFound"
      ? {
          authStatus: 202,
          sessionCallsAfterAuth: 0,
          badJsonStatus: 400,
          badJsonIsJson: true,
          badJsonError: "入力が正しくありません",
          notFoundStatus: 404,
          nfIsJson: true,
          nfError: "見つかりませんでした",
          crashStatus: 500,
          crashIsJson: true,
          hasCrashError: true,
          http418Status: 500,
          errorsLen: 3,
          crashLogged: true,
          teapotLogged: true,
          wMeStatus: 200,
          wFavSongsStatus: 200,
          wFavArtistsStatus: 200,
          wPostStatus: 201,
          wSearchStatus: 503,
          wLogStatus: 201,
          wiredFetchSongCalls: 3,
          wiredFetchArtistCalls: 1,
          wiredLoadEmbeddingCalls: 1,
          wiredEmbedNewPostCalls: 1,
          wiredLocalSimCalls: 2,
        }
      : { ok: true },
  driver: async (h: { id: (typeof APP_CASES)[number] }, observe) => {
    const cap = captureConsole();
    try {
      const { createApp, createScheduledHandler } = await import("../../src/app.ts");

      if (h.id === "authBypassMalformedJsonUnknownErrorAndNotFound") {
        const db = await getCleanDb();
        let getSessionCount = 0;
        const throwOnGetSession = false;
        const app = createApp(
          makeBaseDeps(db, {
            auth: {
              handler: async (req) =>
                new Response(JSON.stringify({ url: req.url }), { status: 202 }),
              getSession: async () => {
                getSessionCount += 1;
                if (throwOnGetSession) {
                  throw new Error("unexpected boom");
                }
                return makeSessionRecord(makeUser());
              },
            },
          }),
        );

        // /api/auth/* bypasses sessionMiddleware
        const authRes = await app.request("/api/auth/session");
        const sessionCallsAfterAuth = getSessionCount;

        // Malformed JSON -> JSON 400 (not text/plain 400)
        const badJsonRes = await app.request("/api/posts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{broken",
        });
        const badJsonCt = badJsonRes.headers.get("content-type") ?? "";
        const badJsonBody: unknown = badJsonCt.includes("application/json")
          ? await badJsonRes.json()
          : null;

        // Unknown /api/* route -> JSON 404
        const notFoundRes = await app.request("/api/no-such-endpoint");
        const nfCt = notFoundRes.headers.get("content-type") ?? "";
        const nfBody: unknown = nfCt.includes("application/json") ? await notFoundRes.json() : null;

        // Unexpected throw outside try -> JSON 500 + logError, plus non-400 HTTPException -> JSON 500 + logError
        const appThrow = createApp(
          makeBaseDeps(db, {
            embeddings: {
              loadEmbedding: async () => {
                throw new Error("sync/async crash");
              },
              embedNewPost: async () => {},
            },
          }),
        );
        const crashRes = await appThrow.request("/api/posts/search?q=test");
        const crashCt = crashRes.headers.get("content-type") ?? "";
        const crashBody: unknown = crashCt.includes("application/json")
          ? await crashRes.json()
          : null;

        const appHttp418 = createApp(
          makeBaseDeps(db, {
            embeddings: {
              loadEmbedding: async () => {
                throw new HTTPException(418, { message: "teapot" });
              },
              embedNewPost: async () => {},
            },
          }),
        );
        const http418Res = await appHttp418.request("/api/posts/search?q=test");

        // Verify createApp forwards all deps into mounted users, posts, and listening-logs routes
        await db.insert(users).values({
          id: "u1",
          publicId: "pub-u1",
          email: "u1@example.com",
          name: "User 1",
        });
        let wiredFetchSongCalls = 0;
        let wiredFetchArtistCalls = 0;
        let wiredLoadEmbeddingCalls = 0;
        let wiredEmbedNewPostCalls = 0;
        let wiredLocalSimCalls = 0;
        const waited: Array<Promise<unknown>> = [];
        const execCtx: ExecutionContext = {
          waitUntil: (p: Promise<unknown>) => {
            waited.push(p);
          },
          passThroughOnException: () => {},
          props: {},
        };
        const baseForWire = makeBaseDeps(db);
        const wiredApp = createApp({
          ...baseForWire,
          appleMusic: {
            ...baseForWire.appleMusic,
            fetchSong: async (songId) => {
              wiredFetchSongCalls += 1;
              const baseSong = await baseForWire.appleMusic.fetchSong(songId);
              if (baseSong instanceof Error) {
                return baseSong;
              }
              const isrcBySong = new Map([
                ["s-post", "JPAB00000002"],
                ["s-log", "JPAB00000003"],
              ]);
              return {
                ...baseSong,
                appleSongId: songId,
                isrc: isrcBySong.get(songId) ?? "JPAB00000001",
              };
            },
            fetchArtist: async () => {
              wiredFetchArtistCalls += 1;
              return {
                id: "art-1",
                name: "Artist 1",
                artworkUrl: "https://ex.com/{w}x{h}.jpg",
                url: "https://music.apple.com/jp/artist/art-1",
              };
            },
          },
          embeddings: {
            loadEmbedding: async () => {
              wiredLoadEmbeddingCalls += 1;
              return baseForWire.embeddings.loadEmbedding();
            },
            embedNewPost: async () => {
              wiredEmbedNewPostCalls += 1;
            },
          },
          localSimilar: {
            enabled: () => {
              wiredLocalSimCalls += 1;
              return false;
            },
            simulate: async () => [],
          },
        });
        const wMe = await wiredApp.request("/api/me");
        const wFavSongs = await wiredApp.request("/api/me/favorite-songs", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ items: [{ songId: "123", isrc: "JPAB00000001" }] }),
        });
        const wFavArtists = await wiredApp.request("/api/me/favorite-artists", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ items: [{ artistId: "art-1" }] }),
        });
        const wPost = await wiredApp.fetch(
          new Request("http://localhost/api/posts", {
            method: "POST",
            headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.1" },
            body: JSON.stringify({ content: "wired", songId: "s-post", isrc: "JPAB00000002" }),
          }),
          {},
          execCtx,
        );
        await Promise.all(waited);
        const wSearch = await wiredApp.request("/api/posts/search?q=wired");
        const wLog = await wiredApp.request("/api/listening-logs", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ songId: "s-log", isrc: "JPAB00000003", listenedOn: "2026-12-08" }),
        });

        observe("app", {
          authStatus: authRes.status,
          sessionCallsAfterAuth,
          badJsonStatus: badJsonRes.status,
          badJsonIsJson: badJsonCt.includes("application/json"),
          badJsonError: prop(badJsonBody, "error"),
          notFoundStatus: notFoundRes.status,
          nfIsJson: nfCt.includes("application/json"),
          nfError: prop(nfBody, "error"),
          crashStatus: crashRes.status,
          crashIsJson: crashCt.includes("application/json"),
          hasCrashError: typeof prop(crashBody, "error") === "string",
          http418Status: http418Res.status,
          errorsLen: cap.errors.length,
          crashLogged: cap.errors.some((e) => prop(e, "message") === "sync/async crash"),
          teapotLogged: cap.errors.some((e) => prop(e, "message") === "teapot"),
          wMeStatus: wMe.status,
          wFavSongsStatus: wFavSongs.status,
          wFavArtistsStatus: wFavArtists.status,
          wPostStatus: wPost.status,
          wSearchStatus: wSearch.status,
          wLogStatus: wLog.status,
          wiredFetchSongCalls,
          wiredFetchArtistCalls,
          wiredLoadEmbeddingCalls,
          wiredEmbedNewPostCalls,
          wiredLocalSimCalls,
        });
        return;
      }

      // scheduledHandlerPurgesAndLogs
      const db = await getCleanDb();
      const oldDate = new Date("2025-01-01T00:00:00Z");
      await db.insert(users).values({
        id: "del-user",
        publicId: "pub-del",
        email: "del@ex.com",
        name: "Del",
        deletedAt: oldDate,
      });
      await db.insert(songs).values({
        isrc: "JP0000000001",
        appleSongId: "s1",
        title: "T",
        artistName: "A",
        albumName: "Al",
        durationMs: 1000,
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/s1",
        fetchedAt: new Date(),
      });
      await db.insert(posts).values({
        id: "p1",
        userId: "del-user",
        songIsrc: "JP0000000001",
        content: "old",
      });
      await db.insert(postSimilarCaches).values({
        postId: "p1",
        includeSameSong: 0,
        expiresAt: oldDate,
      });
      await db.insert(sessions).values({
        id: "exp-sess",
        token: "tok-exp",
        userId: "del-user",
        expiresAt: oldDate,
      });

      const runOk = createScheduledHandler({ db });
      await runOk(new Date("2026-12-08T00:00:00Z").getTime());

      const remainingUsers = await db.select().from(users);
      const remainingCaches = await db.select().from(postSimilarCaches);

      const runFail = createScheduledHandler({ db: getBrokenDb() });
      await runFail(new Date("2026-12-08T00:00:00Z").getTime());

      observe("app", {
        ok:
          remainingUsers.length === 0 &&
          remainingCaches.length === 0 &&
          cap.logs.length === 1 &&
          String(cap.logs[0]?.[0]) === "期限を過ぎた行を物理削除しました" &&
          cap.errors.length === 1,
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
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_APP);
    }
    const obs = trace.find((o) => o.checkpoint === "app")?.value;
    if (!obs) {
      return violation("app", "missing app observation", L_APP);
    }
    return differs("app", L_APP, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "app returns plain text 400 on malformed JSON instead of JSON 400",
      law: L_APP,
      history: { enumerated: "authBypassMalformedJsonUnknownErrorAndNotFound" },
      corrupt: () => [{ checkpoint: "app", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property H4: adminRoutes, reportsRoutes, musicRoutes, draftAssistRoutes
// =====================================================================

const CORE_ROUTE_CASES = ["adminAndReportsRoutes", "musicAndDraftAssistRoutes"] as const;

oracleProperty({
  id: "api/http-core-feature-routes",
  owns: [
    "src/admin/routes.ts",
    "src/reports/routes.ts",
    "src/songs/routes.ts",
    "src/draft-assist/routes.ts",
  ],
  law: {
    statement:
      "adminRoutes, reportsRoutes, musicRoutes, and draftAssistRoutes validate inputs, enforce status/error mappings, set Cache-Control on /api/music/token, log telemetry & errors, and keep draft-assist endpoints fail-open even on malformed JSON.",
    authority: AUTHORITY,
    limits: "Mounted via createApp against in-memory SQLite and stubbed runtime dependencies.",
  },
  histories: {
    enumerated: CORE_ROUTE_CASES.map((id) => ({ id })),
    states: [...CORE_ROUTE_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: (typeof CORE_ROUTE_CASES)[number] }, observe) => {
    const cap = captureConsole();
    try {
      const { createApp } = await import("../../src/app.ts");
      const db = await getCleanDb();

      if (h.id === "adminAndReportsRoutes") {
        await db.insert(users).values([
          { id: "admin1", publicId: "pub-admin", email: "ad@ex.com", name: "Admin", isAdmin: true },
          { id: "u2", publicId: "pub-u2", email: "u2@ex.com", name: "User 2", isAdmin: false },
        ]);
        await db.insert(songs).values({
          isrc: "JP0000000001",
          appleSongId: "s1",
          title: "Song 1",
          artistName: "Artist 1",
          albumName: "Album 1",
          durationMs: 120_000,
          artworkUrl: "https://ex.com/{w}x{h}.jpg",
          url: "https://ex.com/s1",
          fetchedAt: new Date(),
        });
        await db.insert(posts).values({
          id: "post-1",
          userId: "u2",
          songIsrc: "JP0000000001",
          content: "Nice song",
        });
        await db.insert(reports).values({
          id: "rep-1",
          reporterId: "u2",
          targetUserId: null,
          postId: "post-1",
          reason: "spam",
          detail: null,
          status: "open",
        });

        let currentUserId = "admin1";
        let writeLimitBlocked = false;
        const adminApp = createApp(
          makeBaseDeps(db, {
            auth: {
              handler: async () => new Response("ok"),
              getSession: async () => makeSessionRecord(makeUser({ id: currentUserId })),
            },
            rateLimits: makeRateLimits({
              WRITE_RATE_LIMIT: { limit: async () => ({ success: !writeLimitBlocked }) },
            }),
          }),
        );

        // Admin reports list: bad query 400, non-admin 403, valid 200
        const repBadQ = await adminApp.request("/api/admin/reports?status=bogus");
        currentUserId = "u2";
        const repForbidden = await adminApp.request("/api/admin/reports");
        currentUserId = "admin1";
        const repOk = await adminApp.request("/api/admin/reports?status=open");
        const repOkBody: unknown = await repOk.json();

        // Resolve report: invalid json 400, 404 missing, 200 ok
        const resBad = await adminApp.request("/api/admin/reports/rep-1/resolve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "open" }),
        });
        const res404 = await adminApp.request("/api/admin/reports/missing/resolve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "resolved" }),
        });
        const res404Body: unknown = await res404.json();
        const resOk = await adminApp.request("/api/admin/reports/rep-1/resolve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: "resolved" }),
        });
        const resolvedReport = await db.query.reports.findFirst({ where: { id: "rep-1" } });

        // Hide & unhide post: 200, 404
        const hideOk = await adminApp.request("/api/admin/posts/post-1/hidden", { method: "PUT" });
        const hideOkBody: unknown = await hideOk.json();
        const hiddenPostRow = await db.query.posts.findFirst({ where: { id: "post-1" } });
        const unhideOk = await adminApp.request("/api/admin/posts/post-1/hidden", {
          method: "DELETE",
        });
        const unhideOkBody: unknown = await unhideOk.json();
        const unhiddenPostRow = await db.query.posts.findFirst({ where: { id: "post-1" } });
        const hide404 = await adminApp.request("/api/admin/posts/missing/hidden", {
          method: "PUT",
        });
        const hide404Body: unknown = await hide404.json();
        const unhide404 = await adminApp.request("/api/admin/posts/missing/hidden", {
          method: "DELETE",
        });
        const unhide404Body: unknown = await unhide404.json();

        // Suspend & unsuspend user: self-suspend/unsuspend 400, 404, 200
        const selfSusp = await adminApp.request("/api/admin/users/pub-admin/suspended", {
          method: "PUT",
        });
        const selfSuspBody: unknown = await selfSusp.json();
        const selfUnsusp = await adminApp.request("/api/admin/users/pub-admin/suspended", {
          method: "DELETE",
        });
        const suspOk = await adminApp.request("/api/admin/users/pub-u2/suspended", {
          method: "PUT",
        });
        const suspOkBody: unknown = await suspOk.json();
        const suspendedUserRow = await db.query.users.findFirst({ where: { id: "u2" } });
        const unsuspOk = await adminApp.request("/api/admin/users/pub-u2/suspended", {
          method: "DELETE",
        });
        const unsuspOkBody: unknown = await unsuspOk.json();
        const unsuspendedUserRow = await db.query.users.findFirst({ where: { id: "u2" } });
        const susp404 = await adminApp.request("/api/admin/users/missing/suspended", {
          method: "PUT",
        });
        const susp404Body: unknown = await susp404.json();
        const unsusp404 = await adminApp.request("/api/admin/users/missing/suspended", {
          method: "DELETE",
        });
        const unsusp404Body: unknown = await unsusp404.json();

        // Reports routes: 400 validation, 404 missing target, 400 self-report, 204 ok, 429 rate-limit
        const rptBad = await adminApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam" }),
        });
        const rptBadBody: unknown = await rptBad.json();
        const rpt404 = await adminApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam", publicId: "no-such-user" }),
        });
        const rpt404Body: unknown = await rpt404.json();
        const rptSelf = await adminApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam", publicId: "pub-admin" }),
        });
        const rptSelfBody: unknown = await rptSelf.json();
        const rptOk = await adminApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam", postId: "post-1" }),
        });
        writeLimitBlocked = true;
        const rpt429 = await adminApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam", postId: "post-1" }),
        });

        // Admin DB failure 500 path (users exists with admin1 so requireAdmin passes, then reports table missing -> toResponse 500 + logError)
        const noReportsDb = await createTestDb();
        await noReportsDb.insert(users).values({
          id: "admin1",
          publicId: "pub-admin",
          email: "ad@ex.com",
          name: "Admin",
          isAdmin: true,
        });
        await noReportsDb.$client.execute("DROP TABLE reports");
        const noReportsAdminApp = createApp(
          makeBaseDeps(noReportsDb, {
            auth: {
              handler: async () => new Response("ok"),
              getSession: async () => makeSessionRecord(makeUser({ id: "admin1" })),
            },
          }),
        );
        const rep500 = await noReportsAdminApp.request("/api/admin/reports");
        const rep500Body: unknown = await rep500.json();

        const brokenApp = createApp(makeBaseDeps(getBrokenDb()));
        const rpt500 = await brokenApp.request("/api/reports", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reason: "spam", postId: "post-1" }),
        });
        const rpt500Body: unknown = await rpt500.json();

        observe("core", {
          ok:
            repBadQ.status === 400 &&
            repForbidden.status === 403 &&
            repOk.status === 200 &&
            prop(firstItem(prop(repOkBody, "reports")), "id") === "rep-1" &&
            rep500.status === 500 &&
            prop(rep500Body, "error") ===
              "処理に失敗しました。時間をおいて、もう一度試してください" &&
            resBad.status === 400 &&
            res404.status === 404 &&
            (stringProp(res404Body, "error") ?? "").length > 0 &&
            resOk.status === 200 &&
            resolvedReport?.status === "resolved" &&
            hideOk.status === 200 &&
            prop(hideOkBody, "hidden") === true &&
            hiddenPostRow?.hiddenAt !== null &&
            unhideOk.status === 200 &&
            prop(unhideOkBody, "hidden") === false &&
            unhiddenPostRow?.hiddenAt === null &&
            hide404.status === 404 &&
            (stringProp(hide404Body, "error") ?? "").length > 0 &&
            unhide404.status === 404 &&
            (stringProp(unhide404Body, "error") ?? "").length > 0 &&
            selfSusp.status === 400 &&
            (stringProp(selfSuspBody, "error") ?? "").length > 0 &&
            selfUnsusp.status === 400 &&
            suspOk.status === 200 &&
            prop(suspOkBody, "suspended") === true &&
            suspendedUserRow?.suspendedAt !== null &&
            unsuspOk.status === 200 &&
            prop(unsuspOkBody, "suspended") === false &&
            unsuspendedUserRow?.suspendedAt === null &&
            susp404.status === 404 &&
            (stringProp(susp404Body, "error") ?? "").length > 0 &&
            unsusp404.status === 404 &&
            (stringProp(unsusp404Body, "error") ?? "").length > 0 &&
            rptBad.status === 400 &&
            Array.isArray(prop(rptBadBody, "issues")) &&
            rpt404.status === 404 &&
            (stringProp(rpt404Body, "error") ?? "").length > 0 &&
            rptSelf.status === 400 &&
            (stringProp(rptSelfBody, "error") ?? "").length > 0 &&
            rptOk.status === 204 &&
            rpt429.status === 429 &&
            rpt500.status === 500 &&
            prop(rpt500Body, "error") ===
              "通報できませんでした。時間をおいて、もう一度試してください" &&
            cap.errors.length === 2 &&
            cap.errors.every((e) => prop(e, "name") !== "TypeError"),
        });
        return;
      }

      // musicAndDraftAssistRoutes
      let tokenOriginSeen: string | null = null;
      let tokenShouldFail = false;
      let adapterState: "ok" | "configErr" | "throwEval" | "throwHttp500" = "ok";
      let draftLimitOk = true;
      let seenDraftLimitKey: string | null = null;

      const app = createApp(
        makeBaseDeps(db, {
          appleMusic: {
            getDeveloperToken: async ({ origin }) => {
              tokenOriginSeen = origin;
              if (tokenShouldFail) {
                return new DeveloperTokenError();
              }
              return { token: "dev-jwt", expiresAt: 123_456 };
            },
            fetchSong: async () => new AppleSongNotFoundError({ songId: "x" }),
            fetchArtist: async () => new AppleArtistNotFoundError({ artistId: "x" }),
          },
          rateLimits: makeRateLimits({
            DRAFT_ASSIST_RATE_LIMIT: {
              limit: async ({ key }) => {
                seenDraftLimitKey = key;
                return { success: draftLimitOk };
              },
            },
          }),
          draftAssist: {
            getDecisionAdapter: (): ReturnType<ApiDeps["draftAssist"]["getDecisionAdapter"]> => {
              if (adapterState === "configErr") {
                return new DecisionModelConfigError({ detail: "missing config" });
              }
              if (adapterState === "throwHttp500") {
                throw new HTTPException(500, { message: "http500" });
              }
              const adapter: DecisionModelAdapter = {
                modelVersion: "clef-test-v1",
                evaluate: async () => {
                  if (adapterState === "throwEval") {
                    throw new Error("unexpected evaluate throw");
                  }
                  return {
                    modelVersion: "clef-test-v1",
                    toneType: { choice: "abstract_only", confidence: 0.9 },
                    elements: { space: 0.1, time: 0.1, sound: 0.1, memory: 0.1, emotion: 0.1 },
                    concreteDetail: 0.2,
                  };
                },
              };
              return adapter;
            },
          },
        }),
      );

      // Music token: success + Cache-Control + origin, error -> 500 + logError
      const tokOk = await app.request("https://app.example.com/api/music/token");
      const tokOkBody: unknown = await tokOk.json();
      const tokCc = tokOk.headers.get("Cache-Control");
      tokenShouldFail = true;
      const tokErr = await app.request("https://app.example.com/api/music/token");
      const tokErrBody: unknown = await tokErr.json();

      // Draft assist POST /: normal 200, invalid schema 200 silent, malformed JSON 200 silent, configErr 200 silent, rate-limited 200 silent, unexpected throw 200 silent
      const daOk = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftSessionId: "ds-1",
          trackTitle: "Track",
          draftText: "最高だった",
        }),
      });
      const daOkBody: unknown = await daOk.json();

      const daInvalid = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ draftSessionId: "", trackTitle: "", draftText: "" }),
      });
      const daInvalidBody: unknown = await daInvalid.json();

      const daMalformed = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad-json",
      });
      const daMalformedCt = daMalformed.headers.get("content-type") ?? "";
      const daMalformedBody: unknown = daMalformedCt.includes("application/json")
        ? await daMalformed.json()
        : null;

      adapterState = "configErr";
      const daCfgErr = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftSessionId: "ds-1",
          trackTitle: "Track",
          draftText: "最高だった",
        }),
      });
      const daCfgErrBody: unknown = await daCfgErr.json();

      adapterState = "ok";
      draftLimitOk = false;
      const daLimited = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftSessionId: "ds-1",
          trackTitle: "Track",
          draftText: "最高だった",
        }),
      });
      const daLimitedBody: unknown = await daLimited.json();

      draftLimitOk = true;
      adapterState = "throwHttp500";
      const daHttp500 = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftSessionId: "ds-1",
          trackTitle: "Track",
          draftText: "最高だった",
        }),
      });
      const daHttp500Body: unknown = await daHttp500.json();

      adapterState = "throwEval";
      const daThrow = await app.request("/api/draft-assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          draftSessionId: "ds-1",
          trackTitle: "Track",
          draftText: "最高だった",
        }),
      });
      const daThrowCt = daThrow.headers.get("content-type") ?? "";
      const daThrowBody: unknown = daThrowCt.includes("application/json")
        ? await daThrow.json()
        : null;

      // Draft assist POST /events: valid 204 + logInfo JSON, invalid 204, malformed JSON 204
      const evOk = await app.request("/api/draft-assist/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          event: "empty_hint_tapped",
          draftSessionId: "ds-1",
          angle: "mood",
        }),
      });
      const evInvalid = await app.request("/api/draft-assist/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: "unknown" }),
      });
      const evMalformed = await app.request("/api/draft-assist/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{bad",
      });

      const loggedEvent = cap.logs
        .map((entry) => entry[0])
        .find((item) => typeof item === "string" && item.includes("draft_assist_behavior"));
      const parsedLoggedEvent = typeof loggedEvent === "string" ? JSON.parse(loggedEvent) : null;

      observe("core", {
        ok:
          tokOk.status === 200 &&
          tokenOriginSeen === "https://app.example.com" &&
          tokCc === "private, no-store" &&
          prop(tokOkBody, "token") === "dev-jwt" &&
          tokErr.status === 500 &&
          typeof prop(tokErrBody, "error") === "string" &&
          daOk.status === 200 &&
          prop(daOkBody, "popupId") === "B_ABSTRACT" &&
          prop(daOkBody, "modelVersion") === "clef-test-v1" &&
          daInvalid.status === 200 &&
          prop(daInvalidBody, "popupId") === null &&
          prop(daInvalidBody, "modelVersion") === CLEF_FLASH_MODEL_VERSION &&
          daMalformed.status === 200 &&
          prop(daMalformedBody, "popupId") === null &&
          prop(daMalformedBody, "modelVersion") === CLEF_FLASH_MODEL_VERSION &&
          daCfgErr.status === 200 &&
          prop(daCfgErrBody, "popupId") === null &&
          prop(daCfgErrBody, "modelVersion") === CLEF_FLASH_MODEL_VERSION &&
          daLimited.status === 200 &&
          seenDraftLimitKey === "u1" &&
          prop(daLimitedBody, "popupId") === null &&
          prop(daLimitedBody, "modelVersion") === "clef-test-v1" &&
          daHttp500.status === 200 &&
          prop(daHttp500Body, "popupId") === null &&
          daThrow.status === 200 &&
          prop(daThrowBody, "popupId") === null &&
          evOk.status === 204 &&
          prop(parsedLoggedEvent, "category") === "draft_assist_behavior" &&
          prop(parsedLoggedEvent, "event") === "empty_hint_tapped" &&
          prop(parsedLoggedEvent, "angle") === "mood" &&
          evInvalid.status === 204 &&
          evMalformed.status === 204 &&
          cap.warns.length === 1 &&
          cap.errors.length === 3 &&
          cap.errors.some((e) => prop(e, "message") === "http500") &&
          cap.errors.some((e) => prop(e, "message") === "unexpected evaluate throw") &&
          cap.errors.every((e) => !String(prop(e, "message")).includes("Malformed JSON")),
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
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_CORE);
    }
    const obs = trace.find((o) => o.checkpoint === "core")?.value;
    if (!obs) {
      return violation("core", "missing core observation", L_CORE);
    }
    return differs("core", L_CORE, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "draft-assist returns 400 on malformed JSON instead of fail-open 200/204",
      law: L_CORE,
      history: { enumerated: "musicAndDraftAssistRoutes" },
      corrupt: () => [{ checkpoint: "core", value: { ok: false } }],
    },
  ],
});
