/**
 * This oracle owns Apple Music catalog fetching (`src/lib/apple-music/schemas.ts`,
 * `src/lib/apple-music/catalog.ts`) and song/artist/token repositories & usecases
 * (`src/songs/repository.ts`, `src/songs/usecases/issue-music-kit-token.ts`,
 * `src/artists/repository.ts`).
 *
 * ```ts
 * fetchCatalogSong / fetchCatalogArtist // -> mapped DTO or typed HTTP/schema/ISRC error
 * getOrCreateSong / getOrCreateArtist   // -> DB hit | external fetch + normalized persist | typed error
 * issueMusicKitToken                    // -> origin-scoped DeveloperToken | DeveloperTokenError
 * ```
 */
import type { Client, InArgs, InStatement, ResultSet } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { artists, songs } from "db";
import type { CatalogArtist, CatalogSong } from "../../src/lib/apple-music/catalog.ts";
import {
  AppleArtistNotFoundError,
  AppleMusicRateLimitError,
  AppleMusicRequestError,
  AppleSongNotFoundError,
  DeveloperTokenError,
  SongWithoutIsrcError,
} from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import { ArtistQueryError } from "../../src/artists/errors.ts";
import { SongConflictError, SongQueryError } from "../../src/songs/errors.ts";
import { createTestDb } from "../helpers/db.ts";

/** Wraps client.execute so a test can answer or fail selected statements and pass the rest through. */
function interceptExecute(
  orig: Client["execute"],
  override: (sql: string) => ResultSet | undefined,
): Client["execute"] {
  function execute(stmt: InStatement): Promise<ResultSet>;
  function execute(sql: string, args?: InArgs): Promise<ResultSet>;
  async function execute(stmt: InStatement, args?: InArgs): Promise<ResultSet> {
    const s = (typeof stmt === "string" ? stmt : stmt.sql).trimStart().toLowerCase();
    const answer = override(s);
    if (answer) {
      return answer;
    }
    return typeof stmt === "string" ? orig(stmt, args) : orig(stmt);
  }
  return execute;
}

function emptyResultSet(): ResultSet {
  return {
    columns: [],
    columnTypes: [],
    rows: [],
    rowsAffected: 0,
    lastInsertRowid: undefined,
    toJSON: () => ({}),
  };
}

const AUTHORITY =
  "apps/api/src/lib/apple-music/schemas.ts; apps/api/src/lib/apple-music/catalog.ts; " +
  "apps/api/src/songs/repository.ts; apps/api/src/songs/usecases/issue-music-kit-token.ts; " +
  "apps/api/src/artists/repository.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: reject empty/invalid-length ISRC with SongWithoutIsrcError, allow optional relationships.artists, and normalize ISRC to trimmed uppercase in saveSong.";

const L_CATALOG =
  "M1 fetchCatalogSong and fetchCatalogArtist validate Apple Music responses, enforce 12-char trimmed uppercase ISRC, map optional fields cleanly, and convert 404/429/5xx/JSON/schema/network errors into tagged errors";
const L_REPO =
  "M2 getOrCreateSong and getOrCreateArtist reuse cached rows case-insensitively on ISRC, handle concurrent onConflictDoNothing conflicts, report SongConflictError on appleSongId collision, and issueMusicKitToken forwards origin and errors";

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
      "DELETE FROM post_embeddings",
      "DELETE FROM embedding_changes",
      "DELETE FROM reports",
      "DELETE FROM post_ip_logs",
      "DELETE FROM likes",
      "DELETE FROM listening_logs",
      "DELETE FROM posts",
      "DELETE FROM favorite_songs",
      "DELETE FROM favorite_artists",
      "DELETE FROM songs",
      "DELETE FROM artists",
      "DELETE FROM users",
    ],
    "write",
  );
  return db;
}

// =====================================================================
// Property 1: Apple Music Catalog fetch & Zod schemas
// =====================================================================

type CatalogCaseId = "songMappingAndIsrcGuards" | "artistMappingAndErrors";
const CATALOG_CASES: ReadonlyArray<CatalogCaseId> = [
  "songMappingAndIsrcGuards",
  "artistMappingAndErrors",
];

const respond =
  (status: number, body: unknown = {}): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status });

oracleProperty({
  id: "apple-music/catalog-fetch",
  owns: [
    "src/lib/apple-music/schemas.ts",
    "src/lib/apple-music/catalog.ts#fetchCatalogSong",
    "src/lib/apple-music/catalog.ts#fetchCatalogArtist",
  ],
  law: {
    statement:
      "fetchCatalogSong and fetchCatalogArtist hit jp storefront with l=ja, Bearer token, encoded IDs, map attributes/relationships cleanly (treating missing artists relationship as []), reject missing/blank/non-12-char ISRC via SongWithoutIsrcError, and map 404/429/5xx/JSON/schema/network faults.",
    authority: AUTHORITY,
    limits: "Uses stubbed fetch implementing standard Response semantics.",
  },
  histories: {
    enumerated: CATALOG_CASES.map((id) => ({ id })),
    states: [...CATALOG_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: CatalogCaseId }, observe) => {
    try {
      const { fetchCatalogSong, fetchCatalogArtist } =
        await import("../../src/lib/apple-music/catalog.ts");

      if (h.id === "songMappingAndIsrcGuards") {
        const requests: Array<Request> = [];
        const fullSongRes = await fetchCatalogSong({
          songId: "a/b c",
          developerToken: "dev-tok",
          fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
            requests.push(new Request(input, init));
            return new Response(
              JSON.stringify({
                data: [
                  {
                    id: "1440857781",
                    attributes: {
                      name: "Track",
                      artistName: "Artist",
                      albumName: "Album",
                      durationInMillis: 123_000,
                      artwork: { url: "https://ex/{w}x{h}.jpg" },
                      url: "https://music.apple.com/jp/song/1",
                      isrc: " jpab01234567 ",
                    },
                    relationships: { artists: { data: [{ id: "art1" }, { id: "art2" }] } },
                  },
                ],
              }),
            );
          },
        });
        const reqUrl = new URL(requests[0].url);
        const fullOk =
          !(fullSongRes instanceof Error) &&
          reqUrl.origin === "https://api.music.apple.com" &&
          reqUrl.pathname === "/v1/catalog/jp/songs/a%2Fb%20c" &&
          reqUrl.searchParams.get("include") === "artists" &&
          reqUrl.searchParams.get("l") === "ja" &&
          requests[0].headers.get("Authorization") === "Bearer dev-tok" &&
          fullSongRes.isrc === "JPAB01234567" &&
          fullSongRes.appleSongId === "1440857781" &&
          fullSongRes.title === "Track" &&
          fullSongRes.artistName === "Artist" &&
          fullSongRes.albumName === "Album" &&
          fullSongRes.durationMs === 123_000 &&
          fullSongRes.artworkUrl === "https://ex/{w}x{h}.jpg" &&
          fullSongRes.url === "https://music.apple.com/jp/song/1" &&
          fullSongRes.artistIds.join(",") === "art1,art2";

        // Minimal attributes + relationships: {} (missing artists key) -> nulls and artistIds: []
        const sparseRes = await fetchCatalogSong({
          songId: "s-sparse",
          developerToken: "t",
          fetch: respond(200, {
            data: [{ id: "s-sparse", attributes: { isrc: "USRC99999999" }, relationships: {} }],
          }),
        });
        const noRelRes = await fetchCatalogSong({
          songId: "s-norel",
          developerToken: "t",
          fetch: respond(200, {
            data: [{ id: "s-norel", attributes: { isrc: "USRC99999998" } }],
          }),
        });
        const sparseOk =
          !(sparseRes instanceof Error) &&
          sparseRes.title === null &&
          sparseRes.artistName === null &&
          sparseRes.albumName === null &&
          sparseRes.durationMs === null &&
          sparseRes.artworkUrl === null &&
          sparseRes.url === null &&
          sparseRes.artistIds.length === 0 &&
          !(noRelRes instanceof Error) &&
          noRelRes.artistIds.length === 0;

        // Invalid ISRCs -> SongWithoutIsrcError
        const badIsrcs: Array<string | undefined> = [
          undefined,
          "",
          "   ",
          "JPAB0123",
          "JPAB012345678",
        ];
        const isrcGuardsOk = (
          await Promise.all(
            badIsrcs.map((isrc) =>
              fetchCatalogSong({
                songId: "s-bad",
                developerToken: "t",
                fetch: respond(200, {
                  data: [{ id: "s-bad", attributes: isrc === undefined ? {} : { isrc } }],
                }),
              }),
            ),
          )
        ).every((r) => r instanceof SongWithoutIsrcError && r.message.includes("s-bad"));

        // Song error statuses & faults
        const e404 = await fetchCatalogSong({
          songId: "404id",
          developerToken: "t",
          fetch: respond(404),
        });
        const eEmpty = await fetchCatalogSong({
          songId: "emptyid",
          developerToken: "t",
          fetch: respond(200, { data: [] }),
        });
        const e429 = await fetchCatalogSong({
          songId: "1",
          developerToken: "t",
          fetch: respond(429),
        });
        const e500 = await fetchCatalogSong({
          songId: "1",
          developerToken: "t",
          fetch: respond(503),
        });
        const eBadJson = await fetchCatalogSong({
          songId: "1",
          developerToken: "t",
          fetch: async () => new Response("not-json{", { status: 200 }),
        });
        const eBadSchema = await fetchCatalogSong({
          songId: "1",
          developerToken: "t",
          fetch: respond(200, { unexpected: true }),
        });
        const netErr = new TypeError("net down");
        const eNet = await fetchCatalogSong({
          songId: "1",
          developerToken: "t",
          fetch: async () => {
            throw netErr;
          },
        });

        observe("catalog", {
          ok:
            fullOk &&
            sparseOk &&
            isrcGuardsOk &&
            e404 instanceof AppleSongNotFoundError &&
            e404.message.includes("404id") &&
            eEmpty instanceof AppleSongNotFoundError &&
            eEmpty.message.includes("emptyid") &&
            e429 instanceof AppleMusicRateLimitError &&
            e500 instanceof AppleMusicRequestError &&
            e500.message.includes("/catalog/jp/songs/1") &&
            e500.cause instanceof Error &&
            e500.cause.message === "HTTP 503" &&
            eBadJson instanceof AppleMusicRequestError &&
            eBadJson.message.includes("/catalog/jp/songs/1") &&
            eBadJson.cause instanceof Error &&
            eBadSchema instanceof AppleMusicRequestError &&
            eBadSchema.message.includes("/catalog/jp/songs/1") &&
            eBadSchema.cause instanceof Error &&
            eNet instanceof AppleMusicRequestError &&
            eNet.message.includes("/catalog/jp/songs/1") &&
            eNet.cause === netErr,
        });
        return;
      }

      // artistMappingAndErrors
      const reqs: Array<Request> = [];
      const fullArtist = await fetchCatalogArtist({
        artistId: "art/1 2",
        developerToken: "art-tok",
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          reqs.push(new Request(input, init));
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: "1490256993",
                  attributes: {
                    name: "YOASOBI",
                    artwork: { url: "https://ex/a.jpg" },
                    url: "https://music.apple.com/jp/artist/1",
                  },
                },
              ],
            }),
          );
        },
      });
      const artUrl = new URL(reqs[0].url);
      const sparseArtist = await fetchCatalogArtist({
        artistId: "a2",
        developerToken: "t",
        fetch: respond(200, { data: [{ id: "a2", attributes: {} }] }),
      });

      const a404 = await fetchCatalogArtist({
        artistId: "miss1",
        developerToken: "t",
        fetch: respond(404),
      });
      const aEmpty = await fetchCatalogArtist({
        artistId: "miss2",
        developerToken: "t",
        fetch: respond(200, { data: [] }),
      });
      const a429 = await fetchCatalogArtist({
        artistId: "1",
        developerToken: "t",
        fetch: respond(429),
      });
      const a500 = await fetchCatalogArtist({
        artistId: "1",
        developerToken: "t",
        fetch: respond(500),
      });
      const aBadSchema = await fetchCatalogArtist({
        artistId: "1",
        developerToken: "t",
        fetch: respond(200, { data: [{ id: 123 }] }),
      });
      const artNetErr = new TypeError("artist net");
      const aNet = await fetchCatalogArtist({
        artistId: "1",
        developerToken: "t",
        fetch: async () => {
          throw artNetErr;
        },
      });

      observe("catalog", {
        ok:
          !(fullArtist instanceof Error) &&
          artUrl.pathname === "/v1/catalog/jp/artists/art%2F1%202" &&
          artUrl.searchParams.get("l") === "ja" &&
          artUrl.searchParams.get("include") === null &&
          reqs[0].headers.get("Authorization") === "Bearer art-tok" &&
          fullArtist.id === "1490256993" &&
          fullArtist.name === "YOASOBI" &&
          fullArtist.artworkUrl === "https://ex/a.jpg" &&
          fullArtist.url === "https://music.apple.com/jp/artist/1" &&
          !(sparseArtist instanceof Error) &&
          sparseArtist.id === "a2" &&
          sparseArtist.name === null &&
          sparseArtist.artworkUrl === null &&
          sparseArtist.url === null &&
          a404 instanceof AppleArtistNotFoundError &&
          a404.message.includes("miss1") &&
          aEmpty instanceof AppleArtistNotFoundError &&
          aEmpty.message.includes("miss2") &&
          a429 instanceof AppleMusicRateLimitError &&
          a500 instanceof AppleMusicRequestError &&
          a500.message.includes("/catalog/jp/artists/1") &&
          aBadSchema instanceof AppleMusicRequestError &&
          aNet instanceof AppleMusicRequestError &&
          aNet.cause === artNetErr,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_CATALOG);
    }
    const obs = trace.find((o) => o.checkpoint === "catalog")?.value;
    if (!obs) {
      return violation("catalog", "missing catalog observation", L_CATALOG);
    }
    return differs("catalog", L_CATALOG, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "fetchCatalogSong accepts blank ISRC instead of returning SongWithoutIsrcError",
      law: L_CATALOG,
      history: { enumerated: "songMappingAndIsrcGuards" },
      corrupt: () => [{ checkpoint: "catalog", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 2: Songs & Artists repositories + issueMusicKitToken
// =====================================================================

type RepoCaseId = "songsLifecycleAndConflicts" | "artistsAndTokenUsecase";
const REPO_CASES: ReadonlyArray<RepoCaseId> = [
  "songsLifecycleAndConflicts",
  "artistsAndTokenUsecase",
];

const makeCatalogSong = (overrides: Partial<CatalogSong> = {}): CatalogSong => ({
  isrc: "JPAB01234567",
  appleSongId: "100",
  title: "Track",
  artistName: "Artist",
  albumName: null,
  durationMs: 200_000,
  artworkUrl: null,
  url: null,
  artistIds: ["a1"],
  ...overrides,
});

const makeCatalogArtist = (overrides: Partial<CatalogArtist> = {}): CatalogArtist => ({
  id: "a1",
  name: "Artist",
  artworkUrl: null,
  url: null,
  ...overrides,
});

oracleProperty({
  id: "music/songs-artists-and-token-usecase",
  owns: [
    "src/songs/repository.ts#getOrCreateSong",
    "src/songs/usecases/issue-music-kit-token.ts#issueMusicKitToken",
    "src/artists/repository.ts#getOrCreateArtist",
  ],
  law: {
    statement:
      "getOrCreateSong normalizes ISRC case-insensitively, caches hits without fetching, propagates fetch/DB errors as values, recovers concurrent same-ISRC inserts, and reports SongConflictError on appleSongId collisions; getOrCreateArtist caches/recovers/errors symmetrically; issueMusicKitToken delegates origin and returns token or DeveloperTokenError.",
    authority: AUTHORITY,
    limits: "Uses libSQL in-memory DB and targeted client.execute fault/race injection.",
  },
  histories: {
    enumerated: REPO_CASES.map((id) => ({ id })),
    states: [...REPO_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: RepoCaseId }, observe) => {
    try {
      const [{ getOrCreateSong }, { getOrCreateArtist }, { issueMusicKitToken }] =
        await Promise.all([
          import("../../src/songs/repository.ts"),
          import("../../src/artists/repository.ts"),
          import("../../src/songs/usecases/issue-music-kit-token.ts"),
        ]);
      const db = await getCleanDb();

      if (h.id === "songsLifecycleAndConflicts") {
        // 1) Fetch & save normalizes lowercase/padded ISRC from fetchSong
        const fetchCalls: Array<string> = [];
        const created = await getOrCreateSong({
          db,
          songId: "apple-1",
          isrc: "  jpab00000001 ",
          fetchSong: async (id) => {
            fetchCalls.push(id);
            return makeCatalogSong({ isrc: "  jpab09999999  ", appleSongId: "apple-1" });
          },
        });
        const savedOk =
          !(created instanceof Error) &&
          fetchCalls.join(",") === "apple-1" &&
          created.isrc === "JPAB09999999" &&
          created.appleSongId === "apple-1" &&
          created.fetchedAt instanceof Date;

        // 2) Cache hit on lowercase padded ISRC skips fetchSong
        let hitFetchCalls = 0;
        const hit = await getOrCreateSong({
          db,
          songId: "other-id",
          isrc: "  jpab09999999 ",
          fetchSong: async () => {
            hitFetchCalls += 1;
            return new AppleSongNotFoundError({ songId: "other-id" });
          },
        });
        const hitOk =
          !(hit instanceof Error) && hitFetchCalls === 0 && hit.appleSongId === "apple-1";

        // 3) Fetch error returns without DB write
        const nfErr = new AppleSongNotFoundError({ songId: "missing-s" });
        const fetchErrRes = await getOrCreateSong({
          db,
          songId: "missing-s",
          isrc: "JPAB00000002",
          fetchSong: async () => nfErr,
        });
        const countAfterFetchErr = (await db.select().from(songs)).length;

        // 4) appleSongId conflict under different ISRC -> SongConflictError (insert ignored, fallback find null)
        const conflictRes = await getOrCreateSong({
          db,
          songId: "apple-1",
          isrc: "JPAB00000003",
          fetchSong: async () => makeCatalogSong({ isrc: "JPAB00000003", appleSongId: "apple-1" }),
        });
        const conflictOk =
          conflictRes instanceof SongConflictError &&
          conflictRes.message.includes("JPAB00000003") &&
          conflictRes.message.includes("apple-1");

        // 5) Concurrent same-ISRC race + DB fault paths via client.execute spy
        const client = db.$client;
        const origExecute = client.execute.bind(client);
        const boom = new Error("song db boom");
        let mode: "emptySelectFirstOnce" | "selectFail" | "insertFail" | null =
          "emptySelectFirstOnce";

        client.execute = interceptExecute(origExecute, (s) => {
          if (mode === "emptySelectFirstOnce" && s.startsWith("select")) {
            mode = null;
            return emptyResultSet();
          }
          if (mode === "selectFail" && s.startsWith("select")) {
            throw boom;
          }
          if (mode === "insertFail" && s.startsWith("insert")) {
            throw boom;
          }
          return undefined;
        });

        let raceRes: Awaited<ReturnType<typeof getOrCreateSong>>;
        let selErrRes: Awaited<ReturnType<typeof getOrCreateSong>>;
        let insErrRes: Awaited<ReturnType<typeof getOrCreateSong>>;
        try {
          raceRes = await getOrCreateSong({
            db,
            songId: "apple-1",
            isrc: "JPAB09999999",
            fetchSong: async () =>
              makeCatalogSong({ isrc: "JPAB09999999", appleSongId: "apple-1" }),
          });
          mode = "selectFail";
          selErrRes = await getOrCreateSong({
            db,
            songId: "apple-2",
            isrc: "JPAB00000004",
            fetchSong: async () =>
              makeCatalogSong({ isrc: "JPAB00000004", appleSongId: "apple-2" }),
          });
          mode = "insertFail";
          insErrRes = await getOrCreateSong({
            db,
            songId: "apple-2",
            isrc: "JPAB00000004",
            fetchSong: async () =>
              makeCatalogSong({ isrc: "JPAB00000004", appleSongId: "apple-2" }),
          });
        } finally {
          client.execute = origExecute;
        }

        const raceOk =
          !(raceRes instanceof Error) &&
          raceRes.isrc === "JPAB09999999" &&
          raceRes.appleSongId === "apple-1";
        const selErrOk =
          selErrRes instanceof SongQueryError &&
          selErrRes.message.includes("JPAB00000004") &&
          selErrRes.cause instanceof Error;
        const insErrOk =
          insErrRes instanceof SongQueryError &&
          insErrRes.message.includes("JPAB00000004") &&
          insErrRes.cause instanceof Error;

        observe("repo", {
          ok:
            savedOk &&
            hitOk &&
            fetchErrRes === nfErr &&
            countAfterFetchErr === 1 &&
            conflictOk &&
            raceOk &&
            selErrOk &&
            insErrOk,
        });
        return;
      }

      // artistsAndTokenUsecase
      const artCalls: Array<string> = [];
      const createdArtist = await getOrCreateArtist({
        db,
        artistId: "art-1",
        fetchArtist: async (id) => {
          artCalls.push(id);
          return makeCatalogArtist({ id: "art-1", name: "Yorushika" });
        },
      });
      const artSavedOk =
        !(createdArtist instanceof Error) &&
        artCalls.join(",") === "art-1" &&
        createdArtist.id === "art-1" &&
        createdArtist.name === "Yorushika" &&
        createdArtist.fetchedAt instanceof Date;

      let artHitCalls = 0;
      const artHit = await getOrCreateArtist({
        db,
        artistId: "art-1",
        fetchArtist: async () => {
          artHitCalls += 1;
          return new AppleArtistNotFoundError({ artistId: "art-1" });
        },
      });
      const artHitOk =
        !(artHit instanceof Error) && artHitCalls === 0 && artHit.name === "Yorushika";

      const artNf = new AppleArtistNotFoundError({ artistId: "art-miss" });
      const artFetchErr = await getOrCreateArtist({
        db,
        artistId: "art-miss",
        fetchArtist: async () => artNf,
      });
      const artCountAfterErr = (await db.select().from(artists)).length;

      // Fault & race paths for getOrCreateArtist
      const client = db.$client;
      const origExecute = client.execute.bind(client);
      const boom = new Error("artist db boom");
      let mode: "emptySelectFirstOnce" | "emptySelectAll" | "selectFail" | "insertFail" | null =
        "emptySelectFirstOnce";

      client.execute = interceptExecute(origExecute, (s) => {
        if (mode === "emptySelectFirstOnce" && s.startsWith("select")) {
          mode = null;
          return emptyResultSet();
        }
        if (mode === "emptySelectAll" && (s.startsWith("select") || s.includes("returning"))) {
          return emptyResultSet();
        }
        if (mode === "selectFail" && s.startsWith("select")) {
          throw boom;
        }
        if (mode === "insertFail" && s.startsWith("insert")) {
          throw boom;
        }
        return undefined;
      });

      let artRace: Awaited<ReturnType<typeof getOrCreateArtist>>;
      let artMissing: Awaited<ReturnType<typeof getOrCreateArtist>>;
      let artSelErr: Awaited<ReturnType<typeof getOrCreateArtist>>;
      let artInsErr: Awaited<ReturnType<typeof getOrCreateArtist>>;
      try {
        artRace = await getOrCreateArtist({
          db,
          artistId: "art-1",
          fetchArtist: async () => makeCatalogArtist({ id: "art-1", name: "Yorushika" }),
        });
        mode = "emptySelectAll";
        artMissing = await getOrCreateArtist({
          db,
          artistId: "art-1",
          fetchArtist: async () => makeCatalogArtist({ id: "art-1", name: "Yorushika" }),
        });
        mode = "selectFail";
        artSelErr = await getOrCreateArtist({
          db,
          artistId: "art-2",
          fetchArtist: async () => makeCatalogArtist({ id: "art-2" }),
        });
        mode = "insertFail";
        artInsErr = await getOrCreateArtist({
          db,
          artistId: "art-2",
          fetchArtist: async () => makeCatalogArtist({ id: "art-2" }),
        });
      } finally {
        client.execute = origExecute;
      }

      // issueMusicKitToken
      const receivedOrigins: Array<string | null> = [];
      const tokRes = await issueMusicKitToken({
        origin: "https://app.recoda.example",
        getDeveloperToken: async ({ origin }) => {
          receivedOrigins.push(origin);
          return { token: "jwt-123", expiresAt: 999 };
        },
      });
      const devErr = new DeveloperTokenError({ cause: new Error("sign fail") });
      const tokErr = await issueMusicKitToken({
        origin: "https://app.recoda.example",
        getDeveloperToken: async () => devErr,
      });

      observe("repo", {
        ok:
          artSavedOk &&
          artHitOk &&
          artFetchErr === artNf &&
          artCountAfterErr === 1 &&
          !(artRace instanceof Error) &&
          artRace.id === "art-1" &&
          artMissing instanceof ArtistQueryError &&
          artMissing.message.includes("art-1") &&
          artMissing.cause instanceof Error &&
          artSelErr instanceof ArtistQueryError &&
          artSelErr.message.includes("art-2") &&
          artSelErr.cause instanceof Error &&
          artInsErr instanceof ArtistQueryError &&
          artInsErr.message.includes("art-2") &&
          artInsErr.cause instanceof Error &&
          receivedOrigins.join(",") === "https://app.recoda.example" &&
          !(tokRes instanceof Error) &&
          tokRes.token === "jwt-123" &&
          tokRes.expiresAt === 999 &&
          tokErr === devErr,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_REPO);
    }
    const obs = trace.find((o) => o.checkpoint === "repo")?.value;
    if (!obs) {
      return violation("repo", "missing repo observation", L_REPO);
    }
    return differs("repo", L_REPO, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "getOrCreateSong persists un-normalized lowercase ISRC without uppercasing",
      law: L_REPO,
      history: { enumerated: "songsLifecycleAndConflicts" },
      corrupt: () => [{ checkpoint: "repo", value: { ok: false } }],
    },
  ],
});
