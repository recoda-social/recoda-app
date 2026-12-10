/**
 * This oracle owns the listening-logs lifecycle for Recoda: creating logs (with or without
 * atomic deduplication), listing by date range, deleting with user ownership, and returning
 * domain errors as values.
 * It owns `src/listening-logs/usecases/{create-listening-log,list-listening-logs,delete-listening-log}.ts`.
 *
 * ```ts
 * createListeningLog({ db, fetchSong, user, input }) // → creates row, or returns earliest row atomically when dedupe: true
 * listListeningLogs({ db, userId, from, to })        // → user's rows in [from, to] ordered by (listenedOn asc, createdAt asc)
 * deleteListeningLog({ db, logId, userId })          // → { id } when owned; ListeningLogNotFoundError otherwise
 * ```
 *
 * Why can `dedupe: true` still create duplicates? Checking `findListeningLogBySongAndDate`
 * before calling `insertListeningLog` has a TOCTOU window: two concurrent calls both observe
 * `null` and both insert rows. Conditional batch insert + select eliminates the race.
 *
 * The laws:
 * - P2 (Create, atomic dedupe & song cache): `createListeningLog` skips `fetchSong` when
 *   the song is already cached in `songs`, creates a distinct row when `dedupe` is absent/false,
 *   enforces at most one row per `(userId, songIsrc, listenedOn)` even under concurrent
 *   `dedupe: true` calls, returns the earliest row when pre-existing duplicates exist, and
 *   isolates across users, songs, and dates.
 * - P3 (Range listing & scoped deletion): `listListeningLogs` returns only the caller's logs
 *   with `from <= listenedOn <= to` ordered by `(listenedOn asc, createdAt asc)` and stripped
 *   output columns; `deleteListeningLog` deletes only the caller's target row and returns
 *   `ListeningLogNotFoundError` without mutating DB for missing or other-user rows.
 * - P4 (Errors as values): `fetchSong` errors pass through without inserts; missing users or
 *   DB write failures return `ListeningLogInsertError` with cause; DB read/delete failures
 *   return `ListeningLogQueryError` with cause; corrupt stored dates return `ListeningLogOutputError`.
 */
import type { Client, InArgs, InStatement, ResultSet, TransactionMode } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { listeningLogs, songs, users } from "db";
import fc from "fast-check";
import type { CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import type { Database } from "../../src/lib/db.ts";
import type { SessionUser } from "../../src/auth/session.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/listening-logs/{repository.ts,schemas.ts,usecases/*.ts}; " +
  "apps/api/tests/listening-logs/usecases/create-listening-log.test.ts; AGENTS.md (errore). " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: createListeningLog with dedupe: true must be atomic under concurrency.";

const SEEDS = [20_261_208];
const T0 = Date.UTC(2026, 10, 1, 0, 0, 0);
const P2 = "P2 create and atomic dedupe";
const P3 = "P3 range list and scoped delete";
const P4 = "P4 listening-log errors as values";

const DATES = ["2026-11-01", "2026-11-10", "2026-11-15", "2026-11-20", "2026-11-30"] as const;

const TEST_SONGS: ReadonlyArray<CatalogSong> = [
  {
    isrc: "JPP302300157",
    appleSongId: "1679278167",
    title: "アイドル",
    artistName: "YOASOBI",
    albumName: "アイドル - Single",
    durationMs: 213_000,
    artworkUrl: "https://example.com/{w}x{h}bb.jpg",
    url: "https://music.apple.com/jp/song/1679278167",
    artistIds: ["1490256993"],
  },
  {
    isrc: "JPXX02000002",
    appleSongId: "2000000002",
    title: "夜に駆ける",
    artistName: "YOASOBI",
    albumName: null,
    durationMs: 258_000,
    artworkUrl: null,
    url: null,
    artistIds: ["1490256993"],
  },
];

/** Reads an observation value as a map of its own fields, or undefined when it is not an object. */
function fieldsOf(value: unknown): Map<string, unknown> | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  return new Map<string, unknown>(Object.entries(value));
}

type BatchStatement = InStatement | [string, InArgs?];

function sqlOf(stmt: BatchStatement): string {
  if (Array.isArray(stmt)) {
    return stmt[0];
  }
  return typeof stmt === "string" ? stmt : stmt.sql;
}

/**
 * Replaces `client.execute` so `onSql` sees each statement's SQL before the real call runs.
 * `onSql` may throw to make the call reject. Returns a function that restores the original.
 */
function interceptExecute(client: Client, onSql: (sql: string) => void): () => void {
  const original = client.execute;
  const real = client.execute.bind(client);
  client.execute = async (stmtOrSql: InStatement, args?: InArgs): Promise<ResultSet> => {
    onSql(sqlOf(stmtOrSql));
    if (typeof stmtOrSql === "string") {
      return real(stmtOrSql, args);
    }
    return real(stmtOrSql.sql, stmtOrSql.args);
  };
  return () => {
    client.execute = original;
  };
}

/** Same as `interceptExecute`, for `client.batch`. */
function interceptBatch(client: Client, onSqls: (sqls: Array<string>) => void): () => void {
  const original = client.batch;
  const real = client.batch.bind(client);
  client.batch = async (
    stmts: Array<BatchStatement>,
    mode?: TransactionMode,
  ): Promise<Array<ResultSet>> => {
    onSqls(stmts.map((s) => sqlOf(s)));
    return real(stmts, mode);
  };
  return () => {
    client.batch = original;
  };
}

function isListAction(value: unknown): value is Extract<ListDelAction, { kind: "list" }> {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "list" &&
    "userId" in value &&
    (value.userId === "u1" || value.userId === "u2") &&
    "fromIdx" in value &&
    typeof value.fromIdx === "number" &&
    "toIdx" in value &&
    typeof value.toIdx === "number"
  );
}

function makeSessionUser(id: "u1" | "u2"): SessionUser {
  return {
    id,
    name: id === "u1" ? "User1" : "User2",
    email: `${id}@example.com`,
    emailVerified: false,
    createdAt: new Date(T0),
    updatedAt: new Date(T0),
    publicId: id === "u1" ? "p1" : "p2",
    isAdmin: false,
  };
}

let sharedDbPromise: Promise<Database> | null = null;
async function getCleanDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  await db.$client.batch(
    ["DELETE FROM listening_logs", "DELETE FROM songs", "DELETE FROM users"],
    "write",
  );
  await db.insert(users).values([
    { id: "u1", name: "User1", email: "u1@example.com", publicId: "p1" },
    { id: "u2", name: "User2", email: "u2@example.com", publicId: "p2" },
  ]);
  return db;
}

// =====================================================================
// Property 1 (P2): Create, Song Cache, and Atomic Dedupe
// =====================================================================

type CreateAction =
  | {
      kind: "create";
      userId: "u1" | "u2";
      songIdx: 0 | 1;
      listenedOn: string;
      dedupe: boolean | undefined;
      lowerIsrc: boolean;
    }
  | {
      kind: "concurrentDedupe";
      userId: "u1" | "u2";
      songIdx: 0 | 1;
      listenedOn: string;
      ways: 2 | 3;
      prewarmSong: boolean;
    };

type CreateHist = {
  seedExistingDuplicates: boolean;
  actions: Array<CreateAction>;
};

const dateArb = fc.constantFrom(...DATES.slice(0, 3));
const userArb = fc.constantFrom<"u1" | "u2">("u1", "u2");
const songIdxArb = fc.constantFrom<0 | 1>(0, 1);

const createActionArb: fc.Arbitrary<CreateAction> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("create" as const),
      userId: userArb,
      songIdx: songIdxArb,
      listenedOn: dateArb,
      dedupe: fc.option(fc.boolean(), { nil: undefined }),
      lowerIsrc: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("concurrentDedupe" as const),
      userId: userArb,
      songIdx: songIdxArb,
      listenedOn: dateArb,
      ways: fc.constantFrom<2 | 3>(2, 3),
      prewarmSong: fc.boolean(),
    }),
  },
);

const createHistArb: fc.Arbitrary<CreateHist> = fc.record({
  seedExistingDuplicates: fc.boolean(),
  actions: fc.array(createActionArb, { minLength: 1, maxLength: 6 }),
});

const p2States = [
  "cached song skips fetch",
  "non-dedupe allows duplicates",
  "concurrent dedupe atomic",
  "earliest pre-existing returned",
  "cross-user isolated",
] as const;

oracleProperty({
  id: "listening-logs/create-and-dedupe",
  owns: ["src/listening-logs/usecases/create-listening-log.ts#createListeningLog"],
  law: {
    statement:
      "createListeningLog caches songs by ISRC without refetching, creates a new row when dedupe is false/undefined, creates at most one row per (userId, songIsrc, listenedOn) even under concurrent dedupe: true calls, and returns the earliest existing row when pre-existing duplicates exist.",
    authority: AUTHORITY,
    limits: "Single database batch serializes inserts per connection.",
  },
  histories: {
    arbitrary: createHistArb,
    states: [...p2States],
    runs: 50,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "cached song skips fetch and non-dedupe duplicates",
        enters: ["cached song skips fetch", "non-dedupe allows duplicates"],
        build: (): CreateHist => ({
          seedExistingDuplicates: false,
          actions: [
            {
              kind: "create",
              userId: "u1",
              songIdx: 0,
              listenedOn: "2026-11-01",
              dedupe: undefined,
              lowerIsrc: true,
            },
            {
              kind: "create",
              userId: "u1",
              songIdx: 0,
              listenedOn: "2026-11-01",
              dedupe: false,
              lowerIsrc: false,
            },
          ],
        }),
      },
      {
        name: "concurrent dedupe cold and warm",
        enters: ["concurrent dedupe atomic", "cached song skips fetch"],
        build: (): CreateHist => ({
          seedExistingDuplicates: false,
          actions: [
            {
              kind: "concurrentDedupe",
              userId: "u1",
              songIdx: 0,
              listenedOn: "2026-11-01",
              ways: 2,
              prewarmSong: false,
            },
            {
              kind: "concurrentDedupe",
              userId: "u1",
              songIdx: 1,
              listenedOn: "2026-11-10",
              ways: 3,
              prewarmSong: true,
            },
          ],
        }),
      },
      {
        name: "pre-existing duplicate timestamps return oldest",
        enters: ["earliest pre-existing returned", "cross-user isolated"],
        build: (): CreateHist => ({
          seedExistingDuplicates: true,
          actions: [
            {
              kind: "create",
              userId: "u1",
              songIdx: 0,
              listenedOn: "2026-11-01",
              dedupe: true,
              lowerIsrc: false,
            },
            {
              kind: "create",
              userId: "u2",
              songIdx: 0,
              listenedOn: "2026-11-01",
              dedupe: true,
              lowerIsrc: false,
            },
          ],
        }),
      },
    ],
  },
  reached: (h) => {
    const out = new Set<string>();
    const cached = new Set<string>();
    const keys = new Set<string>();
    if (h.seedExistingDuplicates) {
      out.add("earliest pre-existing returned");
      cached.add(TEST_SONGS[0].isrc);
      keys.add(`u1|${TEST_SONGS[0].isrc}|2026-11-01`);
    }
    for (const a of h.actions) {
      const isrc = TEST_SONGS[a.songIdx].isrc;
      const key = `${a.userId}|${isrc}|${a.listenedOn}`;
      if (a.kind === "concurrentDedupe") {
        out.add("concurrent dedupe atomic");
        if (a.prewarmSong || cached.has(isrc)) {
          out.add("cached song skips fetch");
        }
        cached.add(isrc);
        keys.add(key);
      } else {
        if (cached.has(isrc)) {
          out.add("cached song skips fetch");
        }
        if (!a.dedupe && keys.has(key)) {
          out.add("non-dedupe allows duplicates");
        }
        if (a.userId === "u2" && keys.has(`u1|${isrc}|${a.listenedOn}`)) {
          out.add("cross-user isolated");
        }
        cached.add(isrc);
        keys.add(key);
      }
    }
    return [...out];
  },
  model: (h: CreateHist) => {
    type ModelRow = { fixedId?: string; userId: string; songIsrc: string; listenedOn: string };
    const cachedSongs = new Set<string>();
    const rowsByKey = new Map<string, Array<ModelRow>>();
    if (h.seedExistingDuplicates) {
      cachedSongs.add(TEST_SONGS[0].isrc);
      rowsByKey.set(`u1|${TEST_SONGS[0].isrc}|2026-11-01`, [
        {
          fixedId: "seed_oldest",
          userId: "u1",
          songIsrc: TEST_SONGS[0].isrc,
          listenedOn: "2026-11-01",
        },
        {
          fixedId: "seed_newer",
          userId: "u1",
          songIsrc: TEST_SONGS[0].isrc,
          listenedOn: "2026-11-01",
        },
      ]);
    }
    const steps: Array<{
      kind: CreateAction["kind"];
      expectedFetches: number;
      expectedRowCountForKey: number;
      reusesOldest: boolean;
      fixedOldestId: string | null;
      songIsrc: string;
      listenedOn: string;
    }> = [];
    for (const a of h.actions) {
      const song = TEST_SONGS[a.songIdx];
      const key = `${a.userId}|${song.isrc}|${a.listenedOn}`;
      const existing = rowsByKey.get(key) ?? [];
      if (a.kind === "concurrentDedupe") {
        if (a.prewarmSong) {
          cachedSongs.add(song.isrc);
        }
        const alreadyCached = cachedSongs.has(song.isrc);
        cachedSongs.add(song.isrc);
        if (existing.length === 0) {
          existing.push({ userId: a.userId, songIsrc: song.isrc, listenedOn: a.listenedOn });
          rowsByKey.set(key, existing);
        }
        steps.push({
          kind: "concurrentDedupe",
          expectedFetches: alreadyCached ? 0 : 1, // with Promise.all pre-cached=0; cold may race fetchSong up to `ways` times
          expectedRowCountForKey: existing.length,
          reusesOldest: existing[0]?.fixedId !== undefined,
          fixedOldestId: existing[0]?.fixedId ?? null,
          songIsrc: song.isrc,
          listenedOn: a.listenedOn,
        });
      } else {
        const alreadyCached = cachedSongs.has(song.isrc);
        cachedSongs.add(song.isrc);
        const reuses = Boolean(a.dedupe && existing.length > 0);
        if (!reuses) {
          existing.push({ userId: a.userId, songIsrc: song.isrc, listenedOn: a.listenedOn });
          rowsByKey.set(key, existing);
        }
        steps.push({
          kind: "create",
          expectedFetches: alreadyCached ? 0 : 1,
          expectedRowCountForKey: existing.length,
          reusesOldest: reuses,
          fixedOldestId: reuses ? (existing[0]?.fixedId ?? null) : null,
          songIsrc: song.isrc,
          listenedOn: a.listenedOn,
        });
      }
    }
    const totalRows = Array.from(rowsByKey.values()).reduce((sum, list) => sum + list.length, 0);
    return { steps, totalRows };
  },
  driver: async (h: CreateHist, observe) => {
    try {
      const { createListeningLog } =
        await import("../../src/listening-logs/usecases/create-listening-log.ts");
      const db = await getCleanDb();
      if (h.seedExistingDuplicates) {
        await db.insert(songs).values({ ...TEST_SONGS[0], fetchedAt: new Date(T0) });
        await db.insert(listeningLogs).values([
          {
            id: "seed_newer",
            userId: "u1",
            songIsrc: TEST_SONGS[0].isrc,
            listenedOn: "2026-11-01",
            createdAt: new Date(T0 + 2000),
          },
          {
            id: "seed_oldest",
            userId: "u1",
            songIsrc: TEST_SONGS[0].isrc,
            listenedOn: "2026-11-01",
            createdAt: new Date(T0 + 1000),
          },
        ]);
      }

      const keyIdsSeen = new Map<string, string>();
      if (h.seedExistingDuplicates) {
        keyIdsSeen.set(`u1|${TEST_SONGS[0].isrc}|2026-11-01`, "seed_oldest");
      }

      for (let i = 0; i < h.actions.length; i++) {
        const a = h.actions[i];
        const song = TEST_SONGS[a.songIdx];
        const user = makeSessionUser(a.userId);
        let fetches = 0;
        const fetchedSongIds: Array<string> = [];
        const fetchSong = async (songId: string) => {
          fetches += 1;
          fetchedSongIds.push(songId);
          return song;
        };

        if (a.kind === "concurrentDedupe") {
          if (a.prewarmSong) {
            await db
              .insert(songs)
              .values({ ...song, fetchedAt: new Date(T0) })
              .onConflictDoNothing();
          }
          const results = await Promise.all(
            Array.from({ length: a.ways }, () =>
              createListeningLog({
                db,
                fetchSong,
                user,
                input: {
                  songId: song.appleSongId,
                  isrc: song.isrc,
                  listenedOn: a.listenedOn,
                  dedupe: true,
                },
              }),
            ),
          );
          const allDb = await db.select().from(listeningLogs);
          const matching = allDb
            .filter(
              (r) =>
                r.userId === a.userId && r.songIsrc === song.isrc && r.listenedOn === a.listenedOn,
            )
            .sort(
              (x, y) => x.createdAt.getTime() - y.createdAt.getTime() || x.id.localeCompare(y.id),
            );
          const ids = results.map((r) =>
            r instanceof Error ? `ERR:${r.name}:${r.message}` : r.id,
          );
          const uniqueIds = new Set(ids);
          if (matching.length >= 1 && !ids[0].startsWith("ERR:")) {
            keyIdsSeen.set(`${a.userId}|${song.isrc}|${a.listenedOn}`, ids[0]);
          }
          observe(`step ${i}`, {
            ok: results.every((r) => !(r instanceof Error)),
            allSameId: uniqueIds.size === 1,
            rowCountForKey: matching.length,
            firstIdMatchesStored: matching.length >= 1 && ids[0] === matching[0]?.id,
            fetches,
            fetchedSongIdOk: fetchedSongIds.every((id) => id === song.appleSongId),
            prewarmed: a.prewarmSong,
          });
        } else {
          const isrcInput = a.lowerIsrc ? song.isrc.toLowerCase() : song.isrc;
          const res = await createListeningLog({
            db,
            fetchSong,
            user,
            input: {
              songId: song.appleSongId,
              isrc: isrcInput,
              listenedOn: a.listenedOn,
              dedupe: a.dedupe,
            },
          });
          const allDb = await db.select().from(listeningLogs);
          const matching = allDb.filter(
            (r) =>
              r.userId === a.userId && r.songIsrc === song.isrc && r.listenedOn === a.listenedOn,
          );
          const key = `${a.userId}|${song.isrc}|${a.listenedOn}`;
          const prevOldest = keyIdsSeen.get(key) ?? null;
          if (!(res instanceof Error) && prevOldest === null) {
            keyIdsSeen.set(key, res.id);
          }
          observe(`step ${i}`, {
            ok: !(res instanceof Error),
            errorName: res instanceof Error ? res.name : null,
            songIsrc: res instanceof Error ? null : res.song.isrc,
            listenedOn: res instanceof Error ? null : res.listenedOn,
            rowCountForKey: matching.length,
            returnedOldestId:
              !(res instanceof Error) && prevOldest !== null ? res.id === prevOldest : null,
            matchesSeedOldest: !(res instanceof Error) ? res.id === "seed_oldest" : null,
            fetches,
            fetchedSongIdOk: fetchedSongIds.every((id) => id === song.appleSongId),
          });
        }
      }

      const finalRows = await db.select().from(listeningLogs);
      observe("final", { totalRows: finalRows.length });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P2);
    }
    for (let i = 0; i < owed.steps.length; i++) {
      const s = owed.steps[i];
      const obs = fieldsOf(trace.find((o) => o.checkpoint === `step ${i}`)?.value);
      if (!obs) {
        return violation(`step ${i}`, "missing step observation", P2);
      }
      if (obs.get("ok") !== true) {
        return violation(
          `step ${i}`,
          `createListeningLog failed: ${JSON.stringify(Object.fromEntries(obs))}`,
          P2,
        );
      }
      if (s.kind === "concurrentDedupe") {
        const diff = differs(
          `step ${i}`,
          P2,
          {
            allSameId: obs.get("allSameId"),
            rowCountForKey: obs.get("rowCountForKey"),
            firstIdMatchesStored: obs.get("firstIdMatchesStored"),
            fetchedSongIdOk: obs.get("fetchedSongIdOk"),
            ...(obs.get("prewarmed") ? { fetches: obs.get("fetches") } : undefined),
          },
          {
            allSameId: true,
            rowCountForKey: s.expectedRowCountForKey,
            firstIdMatchesStored: true,
            fetchedSongIdOk: true,
            ...(obs.get("prewarmed") ? { fetches: s.expectedFetches } : undefined),
          },
        );
        if (diff) {
          return diff;
        }
      } else {
        const diff = differs(
          `step ${i}`,
          P2,
          {
            fetches: obs.get("fetches"),
            fetchedSongIdOk: obs.get("fetchedSongIdOk"),
            rowCountForKey: obs.get("rowCountForKey"),
            songIsrc: obs.get("songIsrc"),
            listenedOn: obs.get("listenedOn"),
            ...(s.reusesOldest ? { returnedOldestId: obs.get("returnedOldestId") } : undefined),
            ...(s.fixedOldestId === "seed_oldest"
              ? { matchesSeedOldest: obs.get("matchesSeedOldest") }
              : undefined),
          },
          {
            fetches: s.expectedFetches,
            fetchedSongIdOk: true,
            rowCountForKey: s.expectedRowCountForKey,
            songIsrc: s.songIsrc,
            listenedOn: s.listenedOn,
            ...(s.reusesOldest ? { returnedOldestId: true } : undefined),
            ...(s.fixedOldestId === "seed_oldest" ? { matchesSeedOldest: true } : undefined),
          },
        );
        if (diff) {
          return diff;
        }
      }
    }
    const fin = trace.find((o) => o.checkpoint === "final")?.value;
    return differs("final", P2, fin, { totalRows: owed.totalRows }) ?? pass;
  },
  calibrations: [
    {
      name: "concurrent dedupe creates duplicate rows",
      law: P2,
      history: { constructed: "concurrent dedupe cold and warm" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 0"
            ? {
                checkpoint: "step 0",
                value: {
                  ...(typeof o.value === "object" && o.value !== null ? o.value : undefined),
                  allSameId: false,
                  rowCountForKey: 2,
                },
              }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 2 (P3): Range Listing & Scoped Deletion
// =====================================================================

type ListDelAction =
  | { kind: "list"; userId: "u1" | "u2"; fromIdx: number; toIdx: number }
  | { kind: "delete"; userId: "u1" | "u2"; targetId: "l1" | "l2" | "l3" | "l4" | "l5" | "missing" };

type ListDelHist = { actions: Array<ListDelAction> };

const SEEDED_LOGS = [
  // Intentionally inserted with reverse createdAt order on 2026-11-10 to test ASC ordering
  {
    id: "l1",
    userId: "u1" as const,
    songIdx: 0 as const,
    listenedOn: "2026-11-10",
    createdAtMs: T0 + 2000,
  },
  {
    id: "l2",
    userId: "u1" as const,
    songIdx: 1 as const,
    listenedOn: "2026-11-10",
    createdAtMs: T0 + 1000,
  },
  {
    id: "l3",
    userId: "u1" as const,
    songIdx: 0 as const,
    listenedOn: "2026-11-01",
    createdAtMs: T0 + 500,
  },
  {
    id: "l4",
    userId: "u1" as const,
    songIdx: 1 as const,
    listenedOn: "2026-11-20",
    createdAtMs: T0 + 3000,
  },
  {
    id: "l5",
    userId: "u2" as const,
    songIdx: 0 as const,
    listenedOn: "2026-11-10",
    createdAtMs: T0 + 1500,
  },
] as const;

const listDelActionArb: fc.Arbitrary<ListDelAction> = fc.oneof(
  fc.tuple(userArb, fc.integer({ min: 0, max: 4 }), fc.integer({ min: 0, max: 4 })).map(
    ([userId, a, b]): ListDelAction => ({
      kind: "list",
      userId,
      fromIdx: Math.min(a, b),
      toIdx: Math.max(a, b),
    }),
    (v): ["u1" | "u2", number, number] => {
      if (!isListAction(v)) {
        throw new Error("not list action");
      }
      return [v.userId, v.fromIdx, v.toIdx];
    },
  ),
  fc.record({
    kind: fc.constant("delete" as const),
    userId: userArb,
    targetId: fc.constantFrom<"l1" | "l2" | "l3" | "l4" | "l5" | "missing">(
      "l1",
      "l2",
      "l3",
      "l4",
      "l5",
      "missing",
    ),
  }),
);

const p3States = [
  "boundary inclusive and sorted",
  "delete own row",
  "delete other user rejected",
  "delete missing rejected",
] as const;

oracleProperty({
  id: "listening-logs/list-and-delete",
  owns: [
    "src/listening-logs/usecases/list-listening-logs.ts#listListeningLogs",
    "src/listening-logs/usecases/delete-listening-log.ts#deleteListeningLog",
  ],
  law: {
    statement:
      "listListeningLogs returns only the caller's rows in [from, to] ordered by (listenedOn asc, createdAt asc); deleteListeningLog removes only the caller's own row and returns ListeningLogNotFoundError otherwise without changing stored rows.",
    authority: AUTHORITY,
    limits: "Seeded timestamps on each date are distinct.",
  },
  histories: {
    arbitrary: fc.record({ actions: fc.array(listDelActionArb, { minLength: 1, maxLength: 6 }) }),
    states: [...p3States],
    runs: 50,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "inclusive boundaries cross-user delete and own delete",
        enters: [
          "boundary inclusive and sorted",
          "delete own row",
          "delete other user rejected",
          "delete missing rejected",
        ],
        build: (): ListDelHist => ({
          actions: [
            { kind: "list", userId: "u1", fromIdx: 0, toIdx: 2 },
            { kind: "delete", userId: "u1", targetId: "l5" },
            { kind: "delete", userId: "u1", targetId: "missing" },
            { kind: "delete", userId: "u1", targetId: "l2" },
            { kind: "list", userId: "u1", fromIdx: 1, toIdx: 1 },
          ],
        }),
      },
    ],
  },
  reached: (h) => {
    const out = new Set<string>();
    const remaining = new Map(SEEDED_LOGS.map((l) => [l.id, l.userId]));
    for (const a of h.actions) {
      if (a.kind === "list") {
        out.add("boundary inclusive and sorted");
      } else if (a.targetId === "missing" || !remaining.has(a.targetId)) {
        out.add("delete missing rejected");
      } else if (remaining.get(a.targetId) === a.userId) {
        out.add("delete own row");
        remaining.delete(a.targetId);
      } else {
        out.add("delete other user rejected");
      }
    }
    return [...out];
  },
  model: (h: ListDelHist) => {
    const rows = new Map<string, (typeof SEEDED_LOGS)[number]>(
      SEEDED_LOGS.map((l) => [l.id, { ...l }]),
    );
    const steps: Array<
      | { kind: "list"; ids: Array<string> }
      | { kind: "delete"; ok: true; id: string }
      | { kind: "delete"; ok: false; error: "ListeningLogNotFoundError"; logId: string }
    > = [];
    for (const a of h.actions) {
      if (a.kind === "list") {
        const from = DATES[a.fromIdx];
        const to = DATES[a.toIdx];
        const matching = Array.from(rows.values())
          .filter((r) => r.userId === a.userId && r.listenedOn >= from && r.listenedOn <= to)
          .sort((x, y) => x.listenedOn.localeCompare(y.listenedOn) || x.createdAtMs - y.createdAtMs)
          .map((r) => r.id);
        steps.push({ kind: "list", ids: matching });
      } else {
        const found = rows.get(a.targetId);
        if (found && found.userId === a.userId) {
          rows.delete(a.targetId);
          steps.push({ kind: "delete", ok: true, id: a.targetId });
        } else {
          steps.push({
            kind: "delete",
            ok: false,
            error: "ListeningLogNotFoundError",
            logId: a.targetId,
          });
        }
      }
    }
    return {
      steps,
      remainingIds: Array.from(rows.keys()).sort(),
    };
  },
  driver: async (h: ListDelHist, observe) => {
    try {
      const { listListeningLogs } =
        await import("../../src/listening-logs/usecases/list-listening-logs.ts");
      const { deleteListeningLog } =
        await import("../../src/listening-logs/usecases/delete-listening-log.ts");
      const db = await getCleanDb();
      await db.insert(songs).values(TEST_SONGS.map((s) => ({ ...s, fetchedAt: new Date(T0) })));
      await db.insert(listeningLogs).values(
        SEEDED_LOGS.map((l) => ({
          id: l.id,
          userId: l.userId,
          songIsrc: TEST_SONGS[l.songIdx].isrc,
          listenedOn: l.listenedOn,
          createdAt: new Date(l.createdAtMs),
        })),
      );

      let lastSql = "";
      const restoreExecute = interceptExecute(db.$client, (sql) => {
        lastSql = sql;
      });

      try {
        for (let i = 0; i < h.actions.length; i++) {
          const a = h.actions[i];
          if (a.kind === "list") {
            const from = DATES[a.fromIdx];
            const to = DATES[a.toIdx];
            lastSql = "";
            const res = await listListeningLogs({ db, userId: a.userId, from, to });
            if (res instanceof Error) {
              observe(`step ${i}`, { kind: "error", name: res.name });
            } else {
              const orderByOk = /order by .*"listened_on"\s+asc,\s*.*"created_at"\s+asc/i.test(
                lastSql,
              );
              observe(`step ${i}`, {
                kind: "list",
                ids: res.logs.map((l) => l.id),
                orderByOk,
                keysOk: res.logs.every(
                  (l) =>
                    Object.keys(l).sort().join(",") === "createdAt,id,listenedOn,song" &&
                    typeof l.song.title === "string",
                ),
              });
            }
          } else {
            const res = await deleteListeningLog({ db, logId: a.targetId, userId: a.userId });
            if (res instanceof Error) {
              observe(`step ${i}`, {
                kind: "delete",
                ok: false,
                error: res.name,
                messageHasId: res.message.includes(a.targetId),
              });
            } else {
              observe(`step ${i}`, { kind: "delete", ok: true, id: res.id });
            }
          }
        }
      } finally {
        restoreExecute();
      }

      const finalRows = await db.select({ id: listeningLogs.id }).from(listeningLogs);
      observe("final", { remainingIds: finalRows.map((r) => r.id).sort() });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P3);
    }
    for (let i = 0; i < owed.steps.length; i++) {
      const s = owed.steps[i];
      const obs = trace.find((o) => o.checkpoint === `step ${i}`)?.value;
      if (!obs) {
        return violation(`step ${i}`, "missing step observation", P3);
      }
      if (s.kind === "list") {
        const diff = differs(`step ${i}`, P3, obs, {
          kind: "list",
          ids: s.ids,
          orderByOk: true,
          keysOk: true,
        });
        if (diff) {
          return diff;
        }
      } else if (s.ok) {
        const diff = differs(`step ${i}`, P3, obs, { kind: "delete", ok: true, id: s.id });
        if (diff) {
          return diff;
        }
      } else {
        const diff = differs(`step ${i}`, P3, obs, {
          kind: "delete",
          ok: false,
          error: s.error,
          messageHasId: true,
        });
        if (diff) {
          return diff;
        }
      }
    }
    const fin = trace.find((o) => o.checkpoint === "final")?.value;
    return differs("final", P3, fin, { remainingIds: owed.remainingIds }) ?? pass;
  },
  calibrations: [
    {
      name: "deleteListeningLog ignores userId ownership check",
      law: P3,
      history: { constructed: "inclusive boundaries cross-user delete and own delete" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 1"
            ? { checkpoint: "step 1", value: { kind: "delete", ok: true, id: "l5" } }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 3 (P4): Errors as Values
// =====================================================================

type FaultMode =
  | "fetchSongError"
  | "missingUserNoDedupe"
  | "missingUserDedupe"
  | "dbFailCreateNoDedupe"
  | "dbFailCreateDedupe"
  | "dbFailList"
  | "dbFailDelete"
  | "corruptList"
  | "corruptDedupeCreate";

const FAULT_MODES: ReadonlyArray<FaultMode> = [
  "fetchSongError",
  "missingUserNoDedupe",
  "missingUserDedupe",
  "dbFailCreateNoDedupe",
  "dbFailCreateDedupe",
  "dbFailList",
  "dbFailDelete",
  "corruptList",
  "corruptDedupeCreate",
];

type FaultHist = { mode: FaultMode };

const FAULT_HISTORIES: ReadonlyArray<FaultHist> = FAULT_MODES.map((mode) => ({ mode }));

oracleProperty({
  id: "listening-logs/errors-as-values",
  owns: [
    "src/listening-logs/usecases/create-listening-log.ts#createListeningLog",
    "src/listening-logs/usecases/list-listening-logs.ts#listListeningLogs",
    "src/listening-logs/usecases/delete-listening-log.ts#deleteListeningLog",
  ],
  law: {
    statement:
      "Every expected failure returns a domain Error value without throwing: fetchSong errors propagate untouched, missing user or DB write failure returns ListeningLogInsertError, DB query/delete failures return ListeningLogQueryError, and invalid stored timestamps return ListeningLogOutputError.",
    authority: AUTHORITY,
    limits: "Fault modes enumerate each error boundary deterministically.",
  },
  histories: {
    enumerated: FAULT_HISTORIES,
    states: [...FAULT_MODES],
  },
  label: (h) => h.mode,
  reached: (h) => [h.mode],
  model: (h: FaultHist) => {
    switch (h.mode) {
      case "fetchSongError":
        return { name: "CustomFetchError", hasCause: false, idInMsg: null };
      case "missingUserNoDedupe":
      case "missingUserDedupe":
        return { name: "ListeningLogInsertError", hasCause: null, idInMsg: null };
      case "dbFailCreateNoDedupe":
      case "dbFailCreateDedupe":
        return { name: "ListeningLogInsertError", hasCause: true, idInMsg: null };
      case "dbFailList":
      case "dbFailDelete":
        return { name: "ListeningLogQueryError", hasCause: true, idInMsg: null };
      case "corruptList":
      case "corruptDedupeCreate":
        return { name: "ListeningLogOutputError", hasCause: true, idInMsg: "l_bad" };
    }
  },
  driver: async (h: FaultHist, observe) => {
    try {
      const { createListeningLog } =
        await import("../../src/listening-logs/usecases/create-listening-log.ts");
      const { listListeningLogs } =
        await import("../../src/listening-logs/usecases/list-listening-logs.ts");
      const { deleteListeningLog } =
        await import("../../src/listening-logs/usecases/delete-listening-log.ts");
      const db = await getCleanDb();
      const song = TEST_SONGS[0];
      const user = makeSessionUser("u1");

      class CustomFetchError extends Error {
        constructor() {
          super("custom fetch boom");
          this.name = "CustomFetchError";
        }
      }

      if (h.mode === "fetchSongError") {
        const res = await createListeningLog({
          db,
          fetchSong: async () => new CustomFetchError(),
          user,
          input: { songId: song.appleSongId, isrc: song.isrc, listenedOn: "2026-11-24" },
        });
        observe("result", {
          isError: res instanceof Error,
          name: res instanceof Error ? res.name : null,
          hasCause: false,
          idInMsg: null,
        });
        return;
      }

      await db.insert(songs).values({ ...song, fetchedAt: new Date(T0) });

      if (h.mode === "missingUserNoDedupe" || h.mode === "missingUserDedupe") {
        const ghost = { ...user, id: "no-such-user" };
        const res = await createListeningLog({
          db,
          fetchSong: async () => song,
          user: ghost,
          input: {
            songId: song.appleSongId,
            isrc: song.isrc,
            listenedOn: "2026-11-24",
            dedupe: h.mode === "missingUserDedupe",
          },
        });
        observe("result", {
          isError: res instanceof Error,
          name: res instanceof Error ? res.name : null,
          hasCause: null,
          idInMsg: null,
        });
        return;
      }

      if (h.mode === "corruptList" || h.mode === "corruptDedupeCreate") {
        await db.$client.execute({
          sql: "INSERT INTO listening_logs (id, user_id, song_isrc, listened_on, created_at) VALUES (?, ?, ?, ?, ?)",
          args: ["l_bad", "u1", song.isrc, "2026-11-24", 8_640_000_000_000_001],
        });
        const res =
          h.mode === "corruptList"
            ? await listListeningLogs({ db, userId: "u1", from: "2026-11-01", to: "2026-11-30" })
            : await createListeningLog({
                db,
                fetchSong: async () => song,
                user,
                input: {
                  songId: song.appleSongId,
                  isrc: song.isrc,
                  listenedOn: "2026-11-24",
                  dedupe: true,
                },
              });
        observe("result", {
          isError: res instanceof Error,
          name: res instanceof Error ? res.name : null,
          hasCause: res instanceof Error ? res.cause instanceof Error : false,
          idInMsg: res instanceof Error && res.message.includes("l_bad") ? "l_bad" : null,
        });
        return;
      }

      const injectedErr = new Error("injected db boom");
      const restoreExecute = interceptExecute(db.$client, (sql) => {
        if (sql.includes("listening_logs")) {
          throw injectedErr;
        }
      });
      const restoreBatch = interceptBatch(db.$client, (sqls) => {
        if (sqls.some((sql) => sql.includes("listening_logs"))) {
          throw injectedErr;
        }
      });
      try {
        const res =
          h.mode === "dbFailCreateNoDedupe"
            ? await createListeningLog({
                db,
                fetchSong: async () => song,
                user,
                input: { songId: song.appleSongId, isrc: song.isrc, listenedOn: "2026-11-24" },
              })
            : h.mode === "dbFailCreateDedupe"
              ? await createListeningLog({
                  db,
                  fetchSong: async () => song,
                  user,
                  input: {
                    songId: song.appleSongId,
                    isrc: song.isrc,
                    listenedOn: "2026-11-24",
                    dedupe: true,
                  },
                })
              : h.mode === "dbFailList"
                ? await listListeningLogs({
                    db,
                    userId: "u1",
                    from: "2026-11-01",
                    to: "2026-11-30",
                  })
                : await deleteListeningLog({ db, logId: "l1", userId: "u1" });
        observe("result", {
          isError: res instanceof Error,
          name: res instanceof Error ? res.name : null,
          hasCause: res instanceof Error ? res.cause instanceof Error : false,
          idInMsg: null,
        });
      } finally {
        restoreExecute();
        restoreBatch();
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P4);
    }
    const value = trace.find((o) => o.checkpoint === "result")?.value;
    const obs = fieldsOf(value);
    if (!obs) {
      return violation("result", "missing result observation", P4);
    }
    return (
      differs("result", P4, value, {
        isError: true,
        name: owed.name,
        hasCause: owed.hasCause === null ? obs.get("hasCause") : owed.hasCause,
        idInMsg: owed.idInMsg,
      }) ?? pass
    );
  },
  calibrations: [
    {
      name: "deleteListeningLog throws instead of returning ListeningLogQueryError",
      law: P4,
      history: { enumerated: "dbFailDelete" },
      corrupt: () => [{ checkpoint: "threw", value: "Error: injected db boom" }],
    },
  ],
});
