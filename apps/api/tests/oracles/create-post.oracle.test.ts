/**
 * This oracle owns post creation (`createPost`), atomic post + IP log + conditional
 * listening-log insertion (`insertPostWithIpLog`), and post validation schemas (`src/posts/schemas.ts`).
 *
 * ```ts
 * createPost({ db, fetchSong, user, ipAddress, input })
 *   // -> MissingIpAddressError if ipAddress is null/empty/whitespace
 *   // -> FetchError without DB writes if fetchSong fails
 *   // -> atomically inserts post + trimmed IP log + deduped listeningLog -> postOutput
 * ```
 */
import type { ResultSet, Row } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { ISRC_LENGTH, listeningLogs, POST_CONTENT_MAX, postIpLogs, posts, songs, users } from "db";
import fc from "fast-check";
import type { SessionUser } from "../../src/auth/session.ts";
import type { CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import { AppleSongNotFoundError } from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/posts/usecases/create-post.ts; apps/api/src/posts/repository.ts; apps/api/src/posts/schemas.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: require non-blank trimmed IP address, trim-before-max content length, and trim+min(1) songId.";

const SEEDS = [20_261_208];
const L_ATOMIC =
  "C1 IP enforcement, song caching, and atomic post + IP log + listeningLog insertion";
const L_ERRORS =
  "C2 post creation errors as values (batch failures, empty returning, corrupt output)";
const L_SCHEMAS = "C3 posts/schemas validation boundaries and trim-before-max order";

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
      "DELETE FROM songs",
      "DELETE FROM users",
    ],
    "write",
  );
  return db;
}

const makeSong = (id: string, isrc: string, title = `Song ${id}`): CatalogSong => ({
  appleSongId: id,
  isrc,
  title,
  artistName: "Artist",
  albumName: "Album",
  durationMs: 180_000,
  artworkUrl: "https://example.com/{w}x{h}.jpg",
  url: `https://music.apple.com/jp/song/${id}`,
  artistIds: ["art-1"],
});

const makeUser = (id: string, publicId: string): SessionUser => ({
  id,
  name: `User ${id}`,
  email: `${id}@example.com`,
  emailVerified: false,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  publicId,
  isAdmin: false,
});

// =====================================================================
// Property 1: createPost & insertPostWithIpLog Atomic Operations
// =====================================================================

type PostOp = {
  userKey: "u1" | "u2";
  songKey: "s1" | "s2" | "missingSong";
  ipMode: "valid" | "padded" | "null" | "empty" | "spaces";
  listenedOn: "2026-11-24" | "2026-11-25" | "omit";
  visibility: "public" | "private" | "omit";
  content: string;
};

type CreateHist = { ops: Array<PostOp> };

const postOpArb: fc.Arbitrary<PostOp> = fc.record({
  userKey: fc.constantFrom<"u1" | "u2">("u1", "u2"),
  songKey: fc.constantFrom<"s1" | "s2" | "missingSong">("s1", "s2", "missingSong"),
  ipMode: fc.constantFrom<"valid" | "padded" | "null" | "empty" | "spaces">(
    "valid",
    "padded",
    "null",
    "empty",
    "spaces",
  ),
  listenedOn: fc.constantFrom<"2026-11-24" | "2026-11-25" | "omit">(
    "2026-11-24",
    "2026-11-25",
    "omit",
  ),
  visibility: fc.constantFrom<"public" | "private" | "omit">("public", "private", "omit"),
  content: fc.constantFrom("好きな曲", "夜のドライブで聴いた"),
});

const atomicStates = [
  "missing or blank ip rejected",
  "missing song aborted without writes",
  "cached song skips fetch",
  "atomic post ip and deduped log",
  "cross-user or day creates separate log",
  "private visibility preserved",
  "default listenedOn formatted YYYY-MM-DD",
] as const;

const SONG_CATALOG = {
  s1: makeSong("1001", "JPP302300001", "First Song"),
  s2: makeSong("1002", "JPP302300002", "Second Song"),
} satisfies Record<"s1" | "s2", CatalogSong>;

type CreateStepObservation =
  | { kind: "error"; name: string; fetchCalls: number }
  | {
      kind: "ok";
      fetchCalls: number;
      visibility: string;
      content: string;
      songIsrc: string;
      dbSongIsrc: string | null;
      savedIp: string | null;
      hasValidId: boolean;
      hasDefaultDateKey: boolean;
    };

/** The run observation's fields, each left as observed so the check compares what the driver saw. */
type RunObservation = {
  steps: ReadonlyArray<unknown>;
  totalPosts: unknown;
  totalIpLogs: unknown;
  allLogsCount: unknown;
  allOmitLogsValid: unknown;
  allLogsValidIds: unknown;
  logKeys: ReadonlyArray<unknown>;
};

const readRunObservation = (v: unknown): RunObservation | undefined => {
  if (typeof v !== "object" || v === null) {
    return undefined;
  }
  const steps: ReadonlyArray<unknown> = "steps" in v && Array.isArray(v.steps) ? v.steps : [];
  const logKeys: ReadonlyArray<unknown> =
    "logKeys" in v && Array.isArray(v.logKeys) ? v.logKeys : [];
  return {
    steps,
    totalPosts: "totalPosts" in v ? v.totalPosts : undefined,
    totalIpLogs: "totalIpLogs" in v ? v.totalIpLogs : undefined,
    allLogsCount: "allLogsCount" in v ? v.allLogsCount : undefined,
    allOmitLogsValid: "allOmitLogsValid" in v ? v.allOmitLogsValid : undefined,
    allLogsValidIds: "allLogsValidIds" in v ? v.allLogsValidIds : undefined,
    logKeys,
  };
};

const EMPTY_RESULT_SET: ResultSet = {
  columns: [],
  columnTypes: [],
  rows: [],
  rowsAffected: 0,
  lastInsertRowid: undefined,
  toJSON: () => ({}),
};

oracleProperty({
  id: "create-post/atomic-and-ip",
  owns: [
    "src/posts/usecases/create-post.ts#createPost",
    "src/posts/repository.ts#insertPostWithIpLog",
  ],
  law: {
    statement:
      "createPost rejects missing/empty/whitespace ipAddress (saving trimmed IP), fetches uncached songs once, propagates fetch errors without DB writes, and atomically inserts post, post_ip_logs, and deduplicated listening_logs per (userId, songIsrc, listenedOn).",
    authority: AUTHORITY,
    limits: "Uses stubbed fetchSong catalog and deterministic users.",
  },
  histories: {
    arbitrary: fc.record({ ops: fc.array(postOpArb, { minLength: 1, maxLength: 6 }) }),
    states: [...atomicStates],
    runs: 50,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "blank ip and missing song never call fetch or write db",
        enters: ["missing or blank ip rejected", "missing song aborted without writes"],
        build: (): CreateHist => ({
          ops: [
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "null",
              listenedOn: "2026-11-24",
              visibility: "public",
              content: "好きな曲",
            },
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "empty",
              listenedOn: "2026-11-24",
              visibility: "public",
              content: "好きな曲",
            },
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "spaces",
              listenedOn: "2026-11-24",
              visibility: "public",
              content: "好きな曲",
            },
            {
              userKey: "u1",
              songKey: "missingSong",
              ipMode: "valid",
              listenedOn: "2026-11-24",
              visibility: "public",
              content: "好きな曲",
            },
          ],
        }),
      },
      {
        name: "padded ip, cached song skip, log dedupe, cross-user isolation, and private visibility",
        enters: [
          "cached song skips fetch",
          "atomic post ip and deduped log",
          "cross-user or day creates separate log",
          "private visibility preserved",
          "default listenedOn formatted YYYY-MM-DD",
        ],
        build: (): CreateHist => ({
          ops: [
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "padded",
              listenedOn: "2026-11-24",
              visibility: "private",
              content: "好きな曲",
            },
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "valid",
              listenedOn: "2026-11-24",
              visibility: "omit",
              content: "夜のドライブで聴いた",
            },
            {
              userKey: "u2",
              songKey: "s1",
              ipMode: "valid",
              listenedOn: "2026-11-24",
              visibility: "public",
              content: "好きな曲",
            },
            {
              userKey: "u1",
              songKey: "s1",
              ipMode: "valid",
              listenedOn: "omit",
              visibility: "public",
              content: "好きな曲",
            },
          ],
        }),
      },
    ],
  },
  reached: (h) => {
    const out = new Set<string>();
    const cachedSongs = new Set<string>();
    const logKeys = new Set<string>();
    for (const op of h.ops) {
      if (op.ipMode === "null" || op.ipMode === "empty" || op.ipMode === "spaces") {
        out.add("missing or blank ip rejected");
        continue;
      }
      if (op.songKey === "missingSong") {
        out.add("missing song aborted without writes");
        continue;
      }
      if (cachedSongs.has(op.songKey)) {
        out.add("cached song skips fetch");
      }
      cachedSongs.add(op.songKey);
      if (op.visibility === "private") {
        out.add("private visibility preserved");
      }
      if (op.listenedOn === "omit") {
        out.add("default listenedOn formatted YYYY-MM-DD");
      } else {
        const key = `${op.userKey}|${op.songKey}|${op.listenedOn}`;
        if (logKeys.has(key)) {
          out.add("atomic post ip and deduped log");
        } else {
          if (logKeys.size > 0) {
            out.add("cross-user or day creates separate log");
          }
          logKeys.add(key);
        }
      }
    }
    return [...out];
  },
  model: (h: CreateHist) => {
    const cachedSongs = new Set<string>();
    const postIps: Array<string> = [];
    const seenDates = new Set<string>();
    const explicitLogKeys: Array<string> = [];
    const steps = h.ops.map((op) => {
      if (op.ipMode === "null" || op.ipMode === "empty" || op.ipMode === "spaces") {
        return { kind: "error" as const, name: "MissingIpAddressError", fetchCalls: 0 };
      }
      if (op.songKey === "missingSong") {
        return { kind: "error" as const, name: "AppleSongNotFoundError", fetchCalls: 1 };
      }
      const fetchCalls = cachedSongs.has(op.songKey) ? 0 : 1;
      cachedSongs.add(op.songKey);
      const savedIp = op.ipMode === "padded" ? "203.0.113.5" : "203.0.113.1";
      postIps.push(savedIp);
      const songIsrc = SONG_CATALOG[op.songKey].isrc;
      if (op.listenedOn !== "omit") {
        const k = `${op.userKey}|${songIsrc}|${op.listenedOn}`;
        if (!seenDates.has(k)) {
          seenDates.add(k);
          explicitLogKeys.push(k);
        }
      }
      return {
        kind: "ok" as const,
        fetchCalls,
        visibility: op.visibility === "omit" ? "public" : op.visibility,
        content: op.content,
        songIsrc,
        dbSongIsrc: songIsrc,
        savedIp,
        hasDefaultDateKey: op.listenedOn === "omit",
      };
    });
    return {
      steps,
      totalPosts: postIps.length,
      totalIpLogs: postIps.length,
      explicitLogKeys,
      minLogCount: explicitLogKeys.length,
    };
  },
  driver: async (h: CreateHist, observe) => {
    try {
      const [{ eq }, { createPost }] = await Promise.all([
        import("drizzle-orm"),
        import("../../src/posts/usecases/create-post.ts"),
      ]);
      const db = await getCleanDb();
      const u1 = makeUser("u1", "pub1");
      const u2 = makeUser("u2", "pub2");
      await db.insert(users).values([
        { id: u1.id, name: u1.name, email: u1.email, publicId: u1.publicId },
        { id: u2.id, name: u2.name, email: u2.email, publicId: u2.publicId },
      ]);

      const steps: Array<CreateStepObservation> = [];
      for (const op of h.ops) {
        let fetchCalls = 0;
        const fetchSong = async (songId: string) => {
          fetchCalls += 1;
          const found = Object.values(SONG_CATALOG).find((s) => s.appleSongId === songId);
          return found ?? new AppleSongNotFoundError({ songId });
        };
        const ipAddress =
          op.ipMode === "valid"
            ? "203.0.113.1"
            : op.ipMode === "padded"
              ? "  203.0.113.5  "
              : op.ipMode === "null"
                ? null
                : op.ipMode === "empty"
                  ? ""
                  : "   ";
        const songMeta =
          op.songKey === "missingSong"
            ? { songId: "999999", isrc: "JPZZ99999999" }
            : {
                songId: SONG_CATALOG[op.songKey].appleSongId,
                isrc: SONG_CATALOG[op.songKey].isrc,
              };

        const res = await createPost({
          db,
          fetchSong,
          user: op.userKey === "u1" ? u1 : u2,
          ipAddress,
          input: {
            ...songMeta,
            content: op.content,
            visibility: op.visibility === "omit" ? "public" : op.visibility,
            ...(op.listenedOn === "omit" ? undefined : { listenedOn: op.listenedOn }),
          },
        });

        if (res instanceof Error) {
          steps.push({ kind: "error", name: res.name, fetchCalls });
        } else {
          const [ipRow] = await db
            .select({ ipAddress: postIpLogs.ipAddress })
            .from(postIpLogs)
            .where(eq(postIpLogs.postId, res.id));
          const [postRow] = await db
            .select({ songIsrc: posts.songIsrc })
            .from(posts)
            .where(eq(posts.id, res.id));
          steps.push({
            kind: "ok",
            fetchCalls,
            visibility: res.visibility,
            content: res.content,
            songIsrc: res.song.isrc,
            dbSongIsrc: postRow?.songIsrc ?? null,
            savedIp: ipRow?.ipAddress ?? null,
            hasValidId: /^[a-z0-9]{12}$/.test(res.id) && !("userId" in res),
            hasDefaultDateKey: op.listenedOn === "omit",
          });
        }
      }

      const allPosts = await db.select().from(posts);
      const allIpLogs = await db.select().from(postIpLogs);
      const allLogs = await db.select().from(listeningLogs);
      const allOmitLogsValid = allLogs.every((l) => /^\d{4}-\d{2}-\d{2}$/.test(l.listenedOn));
      const allLogsValidIds = allLogs.every(
        (l) => typeof l.id === "string" && /^[a-z0-9]{12}$/.test(l.id),
      );
      const logKeys = allLogs.map((l) => `${l.userId}|${l.songIsrc}|${l.listenedOn}`);

      observe("run", {
        steps,
        totalPosts: allPosts.length,
        totalIpLogs: allIpLogs.length,
        allLogsCount: allLogs.length,
        allOmitLogsValid,
        allLogsValidIds,
        logKeys,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ATOMIC);
    }
    const obs = readRunObservation(trace.find((o) => o.checkpoint === "run")?.value);
    if (!obs) {
      return violation("run", "missing run observation", L_ATOMIC);
    }

    for (let i = 0; i < owed.steps.length; i++) {
      const exp = owed.steps[i];
      const got = obs.steps[i];
      if (exp.kind === "error") {
        const diff = differs(`step[${i}]`, L_ATOMIC, got, exp);
        if (diff) {
          return diff;
        }
      } else {
        const diff = differs(`step[${i}]`, L_ATOMIC, got, { ...exp, hasValidId: true });
        if (diff) {
          return diff;
        }
      }
    }

    const totalDiff = differs(
      "totals",
      L_ATOMIC,
      {
        totalPosts: obs.totalPosts,
        totalIpLogs: obs.totalIpLogs,
        allOmitLogsValid: obs.allOmitLogsValid,
        allLogsValidIds: obs.allLogsValidIds,
      },
      {
        totalPosts: owed.totalPosts,
        totalIpLogs: owed.totalIpLogs,
        allOmitLogsValid: true,
        allLogsValidIds: true,
      },
    );
    if (totalDiff) {
      return totalDiff;
    }

    const observedKeySet = new Set(obs.logKeys);
    if (observedKeySet.size !== obs.logKeys.length) {
      return violation(
        "listeningLogs.dedupe",
        "duplicate listening_logs rows for same (userId, songIsrc, listenedOn)",
        L_ATOMIC,
      );
    }
    for (const key of owed.explicitLogKeys) {
      if (!observedKeySet.has(key)) {
        return violation(
          "listeningLogs.expectedKey",
          `missing expected listening_logs key: ${key}`,
          L_ATOMIC,
        );
      }
    }

    // Exact dedupe count when no omit steps exist in this history
    const hasOmitSuccess = h.ops.some(
      (o) =>
        o.listenedOn === "omit" &&
        o.songKey !== "missingSong" &&
        (o.ipMode === "valid" || o.ipMode === "padded"),
    );
    if (!hasOmitSuccess) {
      const logDiff = differs("listeningLogs.count", L_ATOMIC, obs.allLogsCount, owed.minLogCount);
      if (logDiff) {
        return logDiff;
      }
    } else if (typeof obs.allLogsCount !== "number" || obs.allLogsCount < owed.minLogCount) {
      return violation("listeningLogs.count", "fewer listeningLogs than expected", L_ATOMIC);
    }
    return pass;
  },
  calibrations: [
    {
      name: "whitespace-only IP mistakenly creates post",
      law: L_ATOMIC,
      history: { constructed: "blank ip and missing song never call fetch or write db" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "run") {
            return o;
          }
          const v = o.value;
          if (typeof v !== "object" || v === null || !("steps" in v) || !Array.isArray(v.steps)) {
            return o;
          }
          const steps: ReadonlyArray<unknown> = v.steps;
          return {
            checkpoint: "run",
            value: {
              ...v,
              steps: steps.map((s, idx) =>
                idx === 2
                  ? {
                      kind: "ok",
                      fetchCalls: 0,
                      visibility: "public",
                      content: "好きな曲",
                      songIsrc: "JPP302300001",
                      dbSongIsrc: "JPP302300001",
                      savedIp: "   ",
                      hasValidId: true,
                      hasDefaultDateKey: false,
                    }
                  : s,
              ),
            },
          };
        }),
    },
  ],
});

// =====================================================================
// Property 2: createPost Errors as Values
// =====================================================================

type FaultMode = "batchFail" | "emptyReturning" | "corruptRow";

const FAULT_MODES: ReadonlyArray<FaultMode> = ["batchFail", "emptyReturning", "corruptRow"];

oracleProperty({
  id: "create-post/errors-as-values",
  owns: [
    "src/posts/usecases/create-post.ts#createPost",
    "src/posts/repository.ts#insertPostWithIpLog",
  ],
  law: {
    statement:
      "createPost and insertPostWithIpLog return PostInsertError (preserving cause) when DB batch fails or returns empty, and PostOutputError (including postId and cause) when inserted row fails postOutput validation.",
    authority: AUTHORITY,
    limits: "Enumerates DB batch, empty-returning, and output-parse faults.",
  },
  histories: {
    enumerated: FAULT_MODES.map((mode) => ({ mode })),
    states: [...FAULT_MODES],
  },
  label: (h) => h.mode,
  reached: (h) => [h.mode],
  model: (h: { mode: FaultMode }) => {
    switch (h.mode) {
      case "batchFail":
        return { name: "PostInsertError", causeIsBoom: true, hasCause: true, hasPostId: false };
      case "emptyReturning":
        return {
          name: "PostInsertError",
          causeIsBoom: false,
          hasCause: true,
          hasCauseMsg: true,
          hasPostId: false,
        };
      case "corruptRow":
        return { name: "PostOutputError", causeIsBoom: false, hasCause: true, hasPostId: true };
    }
  },
  driver: async (h: { mode: FaultMode }, observe) => {
    try {
      const { createPost } = await import("../../src/posts/usecases/create-post.ts");
      const db = await getCleanDb();
      const user = makeUser("u1", "pub1");
      const song = makeSong("1001", "JPP302300001");
      await db.insert(users).values({
        id: user.id,
        name: user.name,
        email: user.email,
        publicId: user.publicId,
      });
      await db.insert(songs).values({
        isrc: song.isrc,
        appleSongId: song.appleSongId,
        fetchedAt: new Date("2026-01-01T00:00:00Z"),
      });

      const boom = new Error("batch boom");
      const client = db.$client;
      const origBatch = client.batch.bind(client);

      const faultyBatch: typeof client.batch = async (stmts, mode) => {
        if (h.mode === "batchFail") {
          throw boom;
        }
        if (h.mode === "emptyReturning") {
          return [EMPTY_RESULT_SET, EMPTY_RESULT_SET, EMPTY_RESULT_SET];
        }
        const real = await origBatch(stmts, mode);
        if (real[0]?.rows[0]) {
          const idx = real[0].columns.indexOf("created_at");
          const row = real[0].rows[0];
          const descriptors = Object.getOwnPropertyDescriptors(row);
          if (idx >= 0) {
            descriptors[String(idx)] = {
              value: 8_640_000_000_000_001,
              writable: true,
              enumerable: false,
              configurable: true,
            };
          }
          descriptors.created_at = {
            value: 8_640_000_000_000_001,
            writable: true,
            enumerable: true,
            configurable: true,
          };
          const target: Row = { length: row.length };
          const cloned = Object.defineProperties(target, descriptors);
          real[0] = { ...real[0], rows: [cloned] };
        }
        return real;
      };
      client.batch = faultyBatch;

      try {
        const res = await createPost({
          db,
          fetchSong: async () => song,
          user,
          ipAddress: "203.0.113.1",
          input: {
            songId: song.appleSongId,
            isrc: song.isrc,
            content: "hello",
            visibility: "public",
          },
        });
        if (!(res instanceof Error)) {
          observe("fault", { unexpectedOk: true });
          return;
        }
        if (h.mode === "emptyReturning") {
          observe("fault", {
            name: res.name,
            causeIsBoom: res.cause === boom,
            hasCause: res.cause instanceof Error,
            hasCauseMsg: res.cause instanceof Error && res.cause.message.length > 0,
            hasPostId: "postId" in res && typeof res.postId === "string" && res.postId.length > 0,
          });
        } else {
          observe("fault", {
            name: res.name,
            causeIsBoom: res.cause === boom,
            hasCause: res.cause instanceof Error,
            hasPostId: "postId" in res && typeof res.postId === "string" && res.postId.length > 0,
          });
        }
      } finally {
        client.batch = origBatch;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ERRORS);
    }
    const obs = trace.find((o) => o.checkpoint === "fault")?.value;
    if (!obs) {
      return violation("fault", "missing fault observation", L_ERRORS);
    }
    return differs("fault", L_ERRORS, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 3: posts/schemas.ts Validation Contracts
// =====================================================================

type PostSchemaCaseId =
  | "createPostTrimBeforeMaxAndEmoji"
  | "createPostRejectsInvalid"
  | "updateAndQuerySchemas"
  | "outputsAndCursor";

const POST_SCHEMA_CASES: ReadonlyArray<PostSchemaCaseId> = [
  "createPostTrimBeforeMaxAndEmoji",
  "createPostRejectsInvalid",
  "updateAndQuerySchemas",
  "outputsAndCursor",
];

oracleProperty({
  id: "create-post/schemas",
  owns: ["src/posts/schemas.ts"],
  law: {
    statement:
      "createPostInput trims content/songId/isrc before enforcing lengths (1..POST_CONTENT_MAX code points, min 1 songId, 12-char uppercased ISRC) and validates optional listenedOn; update/query/output schemas validate exact shapes.",
    authority: AUTHORITY,
    limits:
      "Enumerates boundary and invalid cases across all exported schemas in posts/schemas.ts.",
  },
  histories: {
    enumerated: POST_SCHEMA_CASES.map((id) => ({ id })),
    states: [...POST_SCHEMA_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: PostSchemaCaseId }, observe) => {
    try {
      const {
        createPostInput,
        encodePostCursor,
        listPostsQuery,
        postOutput,
        postViewOutput,
        searchPostsQuery,
        similarPostsQuery,
        updatePostInput,
      } = await import("../../src/posts/schemas.ts");

      if (h.id === "createPostTrimBeforeMaxAndEmoji") {
        const paddedMax = `  ${"a".repeat(POST_CONTENT_MAX)}  `;
        const emojiMax = "😀".repeat(POST_CONTENT_MAX);
        const r1 = createPostInput.safeParse({
          songId: " 1679278167 ",
          isrc: " jpp302300157 ",
          content: paddedMax,
          listenedOn: "2026-11-24",
        });
        const r2 = createPostInput.safeParse({
          songId: "1",
          isrc: "JPP302300157",
          content: emojiMax,
          visibility: "private",
        });
        const ok =
          r1.success &&
          r1.data.content === "a".repeat(POST_CONTENT_MAX) &&
          r1.data.songId === "1679278167" &&
          r1.data.isrc === "JPP302300157" &&
          r1.data.listenedOn === "2026-11-24" &&
          r2.success &&
          r2.data.visibility === "private";
        observe("schema", { ok });
        return;
      }

      if (h.id === "createPostRejectsInvalid") {
        const bads = [
          { songId: "", isrc: "JPP302300157", content: "hi" },
          { songId: "   ", isrc: "JPP302300157", content: "hi" },
          { songId: "1", isrc: "JPP30230015", content: "hi" },
          { songId: "1", isrc: "JPP3023001578", content: "hi" },
          { songId: "1", isrc: "JPP302300157", content: "   " },
          { songId: "1", isrc: "JPP302300157", content: "a".repeat(POST_CONTENT_MAX + 1) },
          { songId: "1", isrc: "JPP302300157", content: "😀".repeat(POST_CONTENT_MAX + 1) },
          { songId: "1", isrc: "JPP302300157", content: "hi", visibility: "hidden" },
          { songId: "1", isrc: "JPP302300157", content: "hi", listenedOn: "2026-02-30" },
        ];
        observe("schema", {
          ok: bads.every((b) => !createPostInput.safeParse(b).success && ISRC_LENGTH === 12),
        });
        return;
      }

      if (h.id === "updateAndQuerySchemas") {
        const uOk = updatePostInput.safeParse({ visibility: "private" }).success;
        const uFail =
          !updatePostInput.safeParse({}).success &&
          !updatePostInput.safeParse({ visibility: "bad" }).success;
        const qOk = searchPostsQuery.safeParse({ q: ` ${"x".repeat(POST_CONTENT_MAX)} ` });
        const qFail =
          !searchPostsQuery.safeParse({ q: "   " }).success &&
          !searchPostsQuery.safeParse({ q: "x".repeat(POST_CONTENT_MAX + 1) }).success;
        const sDef = similarPostsQuery.parse({});
        const sInc = similarPostsQuery.safeParse({ sameSong: "include" });
        const sBad = !similarPostsQuery.safeParse({ sameSong: "other" }).success;
        const lEmpty = listPostsQuery.safeParse({});
        const lCur = listPostsQuery.safeParse({ cursor: "1700000000000_abc123" });
        const lBad = !listPostsQuery.safeParse({ cursor: "9999999999999999_abc" }).success;
        observe("schema", {
          ok:
            uOk &&
            uFail &&
            qOk.success &&
            qOk.data.q === "x".repeat(POST_CONTENT_MAX) &&
            qFail &&
            sDef.sameSong === "exclude" &&
            sInc.success &&
            sInc.data.sameSong === "include" &&
            sBad &&
            lEmpty.success &&
            lEmpty.data.cursor === undefined &&
            lCur.success &&
            lCur.data.cursor?.id === "abc123" &&
            lBad,
        });
        return;
      }

      // outputsAndCursor
      const song = {
        isrc: "JPP302300157",
        appleSongId: "1",
        title: "Song",
        artistName: "Artist",
        albumName: null,
        durationMs: null,
        artworkUrl: null,
        url: null,
      };
      const out = postOutput.safeParse({
        id: "p1",
        content: "hello",
        visibility: "public",
        createdAt: new Date("2026-01-01T00:00:00Z"),
        song,
      });
      const viewNullSong = postViewOutput.safeParse({
        id: "p1",
        content: "hello",
        visibility: "private",
        likeCount: 0,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        author: { publicId: "pub1", name: "Alice", image: null },
        song: null,
        likedByMe: false,
      });
      const encoded = encodePostCursor({ createdAt: new Date(1_700_000_000_000), id: "p1" });
      observe("schema", {
        ok: out.success && viewNullSong.success && encoded === "1700000000000_p1",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_SCHEMAS);
    }
    const obs = trace.find((o) => o.checkpoint === "schema")?.value;
    if (!obs) {
      return violation("schema", "missing schema observation", L_SCHEMAS);
    }
    return differs("schema", L_SCHEMAS, obs, owed) ?? pass;
  },
});
