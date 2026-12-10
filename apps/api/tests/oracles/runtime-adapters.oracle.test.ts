/**
 * This oracle owns API runtime adapters and HTTP validation helpers:
 * - `src/embeddings/runtime.ts` (`createEmbeddingRuntime`)
 * - `src/draft-assist/runtime.ts` (`createDraftAssistRuntime`)
 * - `src/lib/apple-music/client.ts` (`createAppleMusicClient`)
 * - `src/lib/http.ts` (`INTERNAL_ERROR`, `validateInput`)
 */
import { createClient } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { embeddingTransforms, postEmbeddings, posts, relations, songs, users } from "db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_INPUT_DIMENSIONS, EMBEDDING_MODEL } from "db/constants";
import { drizzle } from "drizzle-orm/libsql";
import { Hono } from "hono";
import { vi } from "vite-plus/test";
import { z } from "zod";
import { EmbeddingRequestError, VectorStoreError } from "../../src/embeddings/errors.ts";
import type { XStoreDatabase, XStoreStatement } from "../../src/embeddings/runtime.ts";
import { EMBEDDING_SOURCE } from "../../src/embeddings/vector-store.ts";
import { encodeHalf } from "../../src/embeddings/vectors.ts";
import { DeveloperTokenError } from "../../src/lib/apple-music/errors.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/embeddings/runtime.ts; apps/api/src/draft-assist/runtime.ts; " +
  "apps/api/src/lib/apple-music/client.ts; apps/api/src/lib/http.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: short-circuit empty embed/put batches, validate AI vector count matches inputs, chunk store.get within D1 parameter limits, and extract uniform DI adapters & HTTP validator helpers.";

const L_EMBED_RUNTIME =
  "H8 createEmbeddingRuntime short-circuits empty embed/put/get, rejects missing data or mismatched AI vector counts, retries D1 schema after failure, chunks >90 store.get IDs within D1 bind limits, caches non-null transform, and logs embedNewPost failures without throwing";
const L_ADAPTERS =
  "H9 createDraftAssistRuntime, createAppleMusicClient, and lib/http.ts wire adapters, short-circuit token errors cleanly, and return unified 400 JSON validation payloads with issues";

let sharedDbPromise: Promise<Database> | null = null;
async function getCleanDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  await db.$client.batch(
    [
      "DELETE FROM post_embeddings",
      "DELETE FROM embedding_metrics",
      "DELETE FROM embedding_transforms",
      "DELETE FROM posts",
      "DELETE FROM songs",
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

function captureErrors() {
  const spy = vi.spyOn(globalThis.console, "error").mockImplementation(() => undefined);
  return {
    errorCount: () => spy.mock.calls.length,
    restore() {
      spy.mockRestore();
    },
  };
}

/** 失敗の原因（cause）が Error のとき、その文言を返す。 */
function causeMessage(error: Error): string | null {
  return error.cause instanceof Error ? error.cause.message : null;
}

/**
 * D1 の all<Row>() は、行の形を呼び出し側の型引数で決める（実行時には確かめない）。
 * その振る舞いを偽物で再現するため、配列であることだけを確かめて Row の配列として通す。
 */
function isRowArray<Row>(value: Array<unknown>): value is Array<Row> {
  return Array.isArray(value);
}

class FakeStatement implements XStoreStatement<FakeStatement> {
  sql: string;
  bound: Array<unknown> = [];
  onRun: () => Promise<object>;
  onAll: (bound: Array<unknown>) => Promise<{ results: Array<unknown> }>;

  constructor(
    sql: string,
    onRun: () => Promise<object>,
    onAll: (bound: Array<unknown>) => Promise<{ results: Array<unknown> }>,
  ) {
    this.sql = sql;
    this.onRun = onRun;
    this.onAll = onAll;
  }

  bind(...values: Array<unknown>): FakeStatement {
    this.bound = values;
    return this;
  }

  run(): Promise<object> {
    return this.onRun();
  }

  async all<Row>(): Promise<{ results: Array<Row> }> {
    const res = await this.onAll(this.bound);
    if (!isRowArray<Row>(res.results)) {
      throw new Error("results is not an array");
    }
    return { results: res.results };
  }
}

// =====================================================================
// Property H8: createEmbeddingRuntime
// =====================================================================

const EMBED_RT_CASES = ["embedAndStore", "transformCacheAndEmbedNewPost"] as const;

oracleProperty({
  id: "api/runtime-embedding-adapter",
  owns: ["src/embeddings/runtime.ts"],
  law: {
    statement:
      "createEmbeddingRuntime short-circuits empty embed/put/get, checks AI payload shape & vector count parity, resets schemaReady after DDL failure, chunks store.get within D1 bind limits, caches non-null transform, and logs embedNewPost failures.",
    authority: AUTHORITY,
    limits:
      "Uses FakeStatement/XStoreDatabase enforcing max 100 bind variables per query and in-memory LibSQL.",
  },
  histories: {
    enumerated: EMBED_RT_CASES.map((id) => ({ id })),
    states: [...EMBED_RT_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: (typeof EMBED_RT_CASES)[number] }) =>
    h.id === "embedAndStore"
      ? {
          noCallsYet: true,
          emptyEmbedEmpty: true,
          emptyPutNull: true,
          emptyGetEmpty: true,
          getSchemaFailErr: true,
          getSchemaFailMsg: "ddl failed",
          getSchemaRetryOk: true,
          schemaFailPutErr: true,
          schemaFailPutMsg: "ddl failed",
          putOk1: true,
          putTimestampValid: true,
          schemaCallsAfterRecovery: 2,
          putBatchErr: true,
          putBatchMsg: "batch fail",
          p1Decoded0: 1,
          p1Decoded1: 2,
          inTwoPlaceholders: true,
          exact180Size: 180,
          exact180Chunks: 2,
          manyMapSize: 195,
          getErr: true,
          getErrMsg: "select failed",
          eReject: true,
          eRejectCause: "ai down",
          eNonObj: true,
          eNoData: true,
          eNoDataCause: "応答に data が無い",
          eMismatch: true,
          eOkLen: 2,
          eOk0: 1,
          eOk1: 2,
        }
      : {
          loadBrokenIsErr: true,
          errCountAfterBroken: 1,
          transient1IsErr: true,
          transient2IsNull: true,
          tBeforeNull: true,
          loadNullOk: true,
          tAfterNotNull: true,
          tCachedSame: true,
          loadOkHasTransform: true,
          loadOkEmbedLen: 1,
          loadOkStoreOk: true,
          savedEmbsLen: 1,
          storeBatch0: "batch:1",
          errorsLen: 2,
        },
  driver: async (h: { id: (typeof EMBED_RT_CASES)[number] }, observe) => {
    const cap = captureErrors();
    try {
      const { createEmbeddingRuntime } = await import("../../src/embeddings/runtime.ts");

      if (h.id === "embedAndStore") {
        let aiCalls = 0;
        let aiMode: "ok" | "reject" | "noData" | "nonObj" | "badCount" = "ok";
        let schemaCalls = 0;
        let schemaFailOnce = true;
        let batchFail = false;
        let allFail = false;
        let allCalls = 0;
        let putTimestamp: number | null = null;
        const seenGetSqls: Array<string> = [];
        const storedRows = new Map<string, Uint8Array>();

        const makeXStore = (): XStoreDatabase<FakeStatement> => ({
          prepare(sql: string) {
            return new FakeStatement(
              sql,
              async () => {
                schemaCalls += 1;
                if (schemaFailOnce) {
                  schemaFailOnce = false;
                  throw new Error("ddl failed");
                }
                return {};
              },
              async (bound) => {
                allCalls += 1;
                seenGetSqls.push(sql);
                if (bound.length === 0 || bound.length > 100) {
                  throw new Error("D1 invalid SQL variable count");
                }
                if (allFail) {
                  throw new Error("select failed");
                }
                const results: Array<{ post_id: string; embedding: ArrayBuffer }> = [];
                for (const id of bound) {
                  const bytes = storedRows.get(String(id));
                  if (bytes) {
                    results.push({ post_id: String(id), embedding: bytes.slice().buffer });
                  }
                }
                return { results };
              },
            );
          },
          async batch(stmts: Array<FakeStatement>) {
            if (batchFail) {
              throw new Error("batch fail");
            }
            for (const stmt of stmts) {
              const postId = String(stmt.bound[0]);
              const bytes = stmt.bound[2];
              const timestamp = stmt.bound[3];
              if (!(bytes instanceof Uint8Array)) {
                throw new Error("embedding is not bytes");
              }
              putTimestamp = typeof timestamp === "number" ? timestamp : null;
              storedRows.set(postId, bytes);
            }
            return [];
          },
        });

        // 0) Fresh runtime where store.get runs BEFORE store.put while DDL fails once, then recovers
        const rtGetFirst = createEmbeddingRuntime({
          db: getBrokenDb(),
          runAi: async () => ({ data: [] }),
          xStore: makeXStore(),
        });
        const getSchemaFail = await rtGetFirst.store.get(["x"]);
        const getSchemaRetryOk = await rtGetFirst.store.get(["x"]);

        schemaCalls = 0;
        schemaFailOnce = true;
        allCalls = 0;
        seenGetSqls.length = 0;

        const rt = createEmbeddingRuntime({
          db: getBrokenDb(),
          runAi: async (model, payload) => {
            aiCalls += 1;
            if (model !== EMBEDDING_SOURCE) {
              throw new Error(`unexpected model: ${model}`);
            }
            if (aiMode === "reject") {
              throw new Error("ai down");
            }
            if (aiMode === "noData") {
              return { data: "not-array" };
            }
            if (aiMode === "nonObj") {
              return null;
            }
            if (aiMode === "badCount") {
              return { data: [] };
            }
            return {
              data: payload.text.map((_, i) => [i + 1, 2, 3]),
            };
          },
          xStore: makeXStore(),
        });

        // 1) Empty embed & empty put must NOT call AI or DDL/batch; empty get must NOT call DDL/all
        const emptyEmbed = await rt.embed([]);
        const emptyPut = await rt.store.put([]);
        const emptyGet = await rt.store.get([]);
        const noCallsYet = aiCalls === 0 && schemaCalls === 0;

        // 2) First DDL fails -> returns VectorStoreError & resets schemaReady so retry succeeds
        const schemaFailPut = await rt.store.put([{ postId: "p0", x: new Float32Array([1, 2]) }]);
        const putOk1 = await rt.store.put([{ postId: "p1", x: new Float32Array([1, 2]) }]);
        const schemaCallsAfterRecovery = schemaCalls;

        // Second put should reuse cached schemaReady (schemaCalls remains 2)
        batchFail = true;
        const putBatchErr = await rt.store.put([{ postId: "p2", x: new Float32Array([3, 4]) }]);
        batchFail = false;

        // Verify stored bytes decode back accurately & parameterized SQL contains (?, ?)
        const gotP1 = await rt.store.get(["p1", "missing-p1"]);
        const inTwoPlaceholders = seenGetSqls.some((s) => s.includes("IN (?, ?)"));

        // Exact 180 IDs (exact multiple of chunk size 90) -> must make exactly 2 queries (no empty 3rd!)
        const exact180 = Array.from({ length: 180 }, (_, i) => `e-${i}`);
        for (const id of exact180) {
          storedRows.set(id, encodeHalf(new Float32Array([1, 2])));
        }
        const allBefore180 = allCalls;
        const exact180Map = await rt.store.get(exact180);
        const exact180Chunks = allCalls - allBefore180;

        // 3) Insert 195 rows & get 197 IDs -> chunks <= 100 variables so D1 does not throw
        const manyIds = Array.from({ length: 195 }, (_, i) => `id-${i}`);
        for (const id of manyIds) {
          storedRows.set(id, encodeHalf(new Float32Array([1, 2])));
        }
        const manyMap = await rt.store.get([...manyIds, "missing-1", "missing-2"]);
        allFail = true;
        const getErr = await rt.store.get(["p1"]);
        allFail = false;

        // 4) embed error / bad shape / count mismatch / success
        aiMode = "reject";
        const eReject = await rt.embed(["hi"]);
        aiMode = "nonObj";
        const eNonObj = await rt.embed(["hi"]);
        aiMode = "noData";
        const eNoData = await rt.embed(["hi"]);
        aiMode = "badCount";
        const eMismatch = await rt.embed(["a", "b"]);
        aiMode = "ok";
        const eOk = await rt.embed(["a", "b"]);

        observe("embedRt", {
          noCallsYet,
          emptyEmbedEmpty: Array.isArray(emptyEmbed) && emptyEmbed.length === 0,
          emptyPutNull: emptyPut === null,
          emptyGetEmpty: emptyGet instanceof Map && emptyGet.size === 0,
          getSchemaFailErr: getSchemaFail instanceof VectorStoreError,
          getSchemaFailMsg: getSchemaFail instanceof Error ? causeMessage(getSchemaFail) : null,
          getSchemaRetryOk: getSchemaRetryOk instanceof Map,
          schemaFailPutErr: schemaFailPut instanceof VectorStoreError,
          schemaFailPutMsg: schemaFailPut instanceof Error ? causeMessage(schemaFailPut) : null,
          putOk1: putOk1 === null,
          putTimestampValid: typeof putTimestamp === "number" && putTimestamp > 0,
          schemaCallsAfterRecovery,
          putBatchErr: putBatchErr instanceof VectorStoreError,
          putBatchMsg: putBatchErr instanceof Error ? causeMessage(putBatchErr) : null,
          p1Decoded0: gotP1 instanceof Map ? (gotP1.get("p1")?.[0] ?? null) : null,
          p1Decoded1: gotP1 instanceof Map ? (gotP1.get("p1")?.[1] ?? null) : null,
          inTwoPlaceholders,
          exact180Size: exact180Map instanceof Map ? exact180Map.size : -1,
          exact180Chunks,
          manyMapSize: manyMap instanceof Map ? manyMap.size : -1,
          getErr: getErr instanceof VectorStoreError,
          getErrMsg: getErr instanceof Error ? causeMessage(getErr) : null,
          eReject: eReject instanceof EmbeddingRequestError,
          eRejectCause: eReject instanceof Error ? causeMessage(eReject) : null,
          eNonObj: eNonObj instanceof EmbeddingRequestError,
          eNoData: eNoData instanceof EmbeddingRequestError,
          eNoDataCause: eNoData instanceof Error ? causeMessage(eNoData) : null,
          eMismatch: eMismatch instanceof EmbeddingRequestError,
          eOkLen: Array.isArray(eOk) ? eOk.length : -1,
          eOk0: Array.isArray(eOk) ? (eOk[0]?.[0] ?? null) : null,
          eOk1: Array.isArray(eOk) ? (eOk[1]?.[0] ?? null) : null,
        });
        return;
      }

      // transformCacheAndEmbedNewPost
      const db = await getCleanDb();
      await db
        .insert(users)
        .values({ id: "u1", publicId: "pub-u1", email: "u1@ex.com", name: "U1" });
      await db.insert(songs).values({
        isrc: "JP0000000001",
        appleSongId: "s1",
        title: "S1",
        artistName: "A1",
        albumName: "Al1",
        durationMs: 120_000,
        artworkUrl: "https://ex.com/{w}x{h}.jpg",
        url: "https://ex.com/s1",
        fetchedAt: new Date(),
      });
      await db.insert(posts).values({
        id: "post-1",
        userId: "u1",
        songIsrc: "JP0000000001",
        content: "warm synth",
      });

      const storeCalls: Array<string> = [];
      let failAi = false;
      const makeRt = (targetDb: Database) =>
        createEmbeddingRuntime({
          db: targetDb,
          runAi: async () => {
            if (failAi) {
              throw new Error("ai failure");
            }
            return {
              data: [
                Array.from({ length: EMBEDDING_INPUT_DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0)),
              ],
            };
          },
          xStore: {
            prepare(sql) {
              return new FakeStatement(
                sql,
                async () => ({}),
                async () => ({ results: [] }),
              );
            },
            async batch(stmts) {
              storeCalls.push(`batch:${stmts.length}`);
              return [];
            },
          },
        });

      // 1) Broken DB loadTransform error -> loadEmbedding returns error; embedNewPost logs transform error & also falls back safely (then DB save fails & logs too)
      const rtBroken = makeRt(getBrokenDb());
      const loadBrokenErr = await rtBroken.loadEmbedding();
      await rtBroken.embedNewPost({ id: "post-1", content: "warm synth" });
      const errCountAfterBroken = cap.errorCount();

      // 1b) Transient loadTransform error -> currentTransform returns Error and MUST NOT cache it!
      // 表の名前を一時的に変えて、1 回目の select だけを失敗させる。
      const rtTransient = makeRt(db);
      await db.$client.execute(
        "ALTER TABLE embedding_transforms RENAME TO embedding_transforms_off",
      );
      const transient1 = await rtTransient.currentTransform();
      await db.$client.execute(
        "ALTER TABLE embedding_transforms_off RENAME TO embedding_transforms",
      );
      const transient2 = await rtTransient.currentTransform();

      // 2) Clean DB with null transform -> caches nothing (null), so inserting transform later reloads it cleanly!
      const rtClean = makeRt(db);
      const tBefore = await rtClean.currentTransform();
      const loadNull = await rtClean.loadEmbedding();

      // Insert transform row
      const a = new Float32Array(EMBEDDING_DIMENSIONS * EMBEDDING_INPUT_DIMENSIONS);
      a[0] = 1;
      const b = new Float32Array(EMBEDDING_DIMENSIONS);
      await db.insert(embeddingTransforms).values({
        model: EMBEDDING_MODEL,
        a: Buffer.from(a.buffer),
        b: Buffer.from(b.buffer),
      });
      const tAfterInsert = await rtClean.currentTransform();
      // Delete from DB now -> cached transform should STILL be returned!
      await db.delete(embeddingTransforms);
      const tCached = await rtClean.currentTransform();
      const loadOk = await rtClean.loadEmbedding();
      const loadOkEmbed = !(loadOk instanceof Error) ? await loadOk.embed(["check"]) : null;
      const loadOkStore = !(loadOk instanceof Error) ? await loadOk.store.get(["missing"]) : null;

      // 3) embedNewPost succeeds cleanly, and logs error if embed fails
      await rtClean.embedNewPost({ id: "post-1", content: "warm synth" });
      const savedEmbs = await db.select().from(postEmbeddings);

      failAi = true;
      await rtClean.embedNewPost({ id: "post-1", content: "warm synth" });
      failAi = false;

      observe("embedRt", {
        loadBrokenIsErr: loadBrokenErr instanceof Error,
        errCountAfterBroken,
        transient1IsErr: transient1 instanceof Error,
        transient2IsNull: transient2 === null,
        tBeforeNull: tBefore === null,
        loadNullOk: !(loadNull instanceof Error) && loadNull.transform === null,
        tAfterNotNull: tAfterInsert !== null && !(tAfterInsert instanceof Error),
        tCachedSame: tCached === tAfterInsert,
        loadOkHasTransform: !(loadOk instanceof Error) && loadOk.transform === tAfterInsert,
        loadOkEmbedLen: Array.isArray(loadOkEmbed) ? loadOkEmbed.length : -1,
        loadOkStoreOk: loadOkStore instanceof Map,
        savedEmbsLen: savedEmbs.length,
        storeBatch0: storeCalls[0] ?? null,
        errorsLen: cap.errorCount(),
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
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_EMBED_RUNTIME);
    }
    const obs = trace.find((o) => o.checkpoint === "embedRt")?.value;
    if (!obs) {
      return violation("embedRt", "missing embedRt observation", L_EMBED_RUNTIME);
    }
    return differs("embedRt", L_EMBED_RUNTIME, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "store.get throws D1 too many SQL variables on >100 IDs when unchunked",
      law: L_EMBED_RUNTIME,
      history: { enumerated: "embedAndStore" },
      corrupt: () => [{ checkpoint: "embedRt", value: { ok: false } }],
    },
    {
      name: "embed([]) unnecessarily calls AI binding or ignores length mismatch",
      law: L_EMBED_RUNTIME,
      history: { enumerated: "embedAndStore" },
      corrupt: () => [{ checkpoint: "embedRt", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property H9: createDraftAssistRuntime, createAppleMusicClient, lib/http.ts
// =====================================================================

const ADAPTER_CASES = ["draftAssistAppleMusicAndHttpValidator"] as const;

oracleProperty({
  id: "api/runtime-misc-adapters-and-http",
  owns: ["src/draft-assist/runtime.ts", "src/lib/apple-music/client.ts", "src/lib/http.ts"],
  law: {
    statement:
      "createDraftAssistRuntime forwards env/runAi/fetchImpl to resolveDecisionAdapter, createAppleMusicClient requests null-origin developer tokens and returns DeveloperTokenError or catalog data, and validateInput enforces unified 400 JSON error + issues.",
    authority: AUTHORITY,
    limits: "Uses globalThis.fetch stub within try/finally.",
  },
  histories: {
    enumerated: ADAPTER_CASES.map((id) => ({ id })),
    states: [...ADAPTER_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    const origFetch = globalThis.fetch;
    try {
      const [{ createDraftAssistRuntime }, { createAppleMusicClient }, httpMod] = await Promise.all(
        [
          import("../../src/draft-assist/runtime.ts"),
          import("../../src/lib/apple-music/client.ts"),
          import("../../src/lib/http.ts"),
        ],
      );

      // 1) createDraftAssistRuntime
      let aiUsed = false;
      const daRt = createDraftAssistRuntime({
        env: { DRAFT_ASSIST_PROVIDER: "clef-flash", DRAFT_ASSIST_MODEL: "@cf/test/model" },
        runAi: async () => {
          aiUsed = true;
          return {
            model: "@cf/test/model",
            answers: {
              tone_type: { choice: "abstract_only", confidence: 0.9 },
              has_space: 0.1,
              has_time: 0.1,
              has_sound: 0.1,
              has_memory: 0.1,
              has_emotion_or_action: 0.8,
              has_concrete_detail: 0.2,
            },
          };
        },
      });
      const adapter = daRt.getDecisionAdapter();
      const daEvalRes =
        adapter instanceof Error
          ? adapter
          : await adapter.evaluate({ trackTitle: "T", draftText: "最高" });

      // 1b) createDraftAssistRuntime with pplx-decider forwards fetchImpl cleanly
      const seenDaFetchUrls: Array<string> = [];
      const daHttpRt = createDraftAssistRuntime({
        env: {
          DRAFT_ASSIST_PROVIDER: "pplx-decider",
          DRAFT_ASSIST_API_URL: "https://da.example/eval",
          DRAFT_ASSIST_API_KEY: "secret-k",
        },
        fetchImpl: async (input) => {
          seenDaFetchUrls.push(String(input));
          return Response.json({
            answers: {
              tone_type: { choice: "abstract_only", confidence: 0.9 },
              has_space: 0.1,
              has_time: 0.1,
              has_sound: 0.1,
              has_memory: 0.1,
              has_emotion_or_action: 0.8,
              has_concrete_detail: 0.2,
            },
          });
        },
      });
      const httpAdapter = daHttpRt.getDecisionAdapter();
      const daHttpRes =
        httpAdapter instanceof Error
          ? httpAdapter
          : await httpAdapter.evaluate({ trackTitle: "T", draftText: "最高" });

      // 2) createAppleMusicClient
      const originsSeen: Array<string | null> = [];
      let failToken = true;
      const amClient = createAppleMusicClient({
        getDeveloperToken: async ({ origin }) => {
          originsSeen.push(origin);
          if (failToken) {
            return new DeveloperTokenError();
          }
          return { token: "jwt-123", expiresAt: 999_999 };
        },
      });
      const songTokErr = await amClient.fetchSong("song-1");
      const artTokErr = await amClient.fetchArtist("art-1");

      failToken = false;
      const directTok = await amClient.getDeveloperToken({ origin: "https://app.example.com" });
      const seenAmUrls: Array<string> = [];
      const seenAmAuths: Array<string | null> = [];
      globalThis.fetch = async (input, init) => {
        const url = String(input);
        seenAmUrls.push(url);
        seenAmAuths.push(new Headers(init?.headers).get("Authorization"));
        if (url.includes("/songs/")) {
          return Response.json({
            data: [
              {
                id: "song-1",
                attributes: {
                  isrc: "JPAB00000001",
                  name: "Song 1",
                  artistName: "Artist 1",
                  albumName: "Album 1",
                  durationInMillis: 180_000,
                  artwork: { url: "https://ex.com/{w}x{h}.jpg" },
                  url: "https://music.apple.com/jp/song/song-1",
                },
              },
            ],
          });
        }
        return Response.json({
          data: [
            {
              id: "art-1",
              attributes: {
                name: "Artist 1",
                artwork: { url: "https://ex.com/{w}x{h}.jpg" },
                url: "https://music.apple.com/jp/artist/art-1",
              },
            },
          ],
        });
      };
      const songOk = await amClient.fetchSong("song-1");
      const artOk = await amClient.fetchArtist("art-1");

      // 3) lib/http validateInput
      const app = new Hono()
        .post(
          "/test",
          httpMod.validateInput("json", z.object({ name: z.string().min(2) }), "名前が短すぎます"),
          (c) => c.json({ ok: c.req.valid("json").name }),
        )
        .get(
          "/q",
          httpMod.validateInput(
            "query",
            z.object({ n: z.coerce.number().int().min(1) }),
            "数が不正",
          ),
          (c) => c.json({ n: c.req.valid("query").n }),
        );
      const badBodyRes = await app.request("/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x" }),
      });
      const badBodyParsed = z
        .object({ error: z.string().optional(), issues: z.array(z.unknown()).optional() })
        .safeParse(await badBodyRes.json());
      const badBody = badBodyParsed.success ? badBodyParsed.data : {};
      const goodBodyRes = await app.request("/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice" }),
      });
      const badQueryRes = await app.request("/q?n=0");
      const goodQueryRes = await app.request("/q?n=5");

      observe("adapters", {
        ok:
          !(adapter instanceof Error) &&
          !(daEvalRes instanceof Error) &&
          aiUsed &&
          !(httpAdapter instanceof Error) &&
          !(daHttpRes instanceof Error) &&
          seenDaFetchUrls[0] === "https://da.example/eval" &&
          songTokErr instanceof DeveloperTokenError &&
          artTokErr instanceof DeveloperTokenError &&
          !(directTok instanceof Error) &&
          directTok.token === "jwt-123" &&
          !(songOk instanceof Error) &&
          songOk.appleSongId === "song-1" &&
          !(artOk instanceof Error) &&
          artOk.id === "art-1" &&
          seenAmUrls.some((u) => u.includes("/songs/song-1")) &&
          seenAmUrls.some((u) => u.includes("/artists/art-1")) &&
          seenAmAuths.length === 2 &&
          seenAmAuths.every((a) => a === "Bearer jwt-123") &&
          originsSeen[2] === "https://app.example.com" &&
          originsSeen.filter((o) => o === null).length === 4 &&
          httpMod.INTERNAL_ERROR === "処理に失敗しました。時間をおいて、もう一度試してください" &&
          badBodyRes.status === 400 &&
          badBody.error === "名前が短すぎます" &&
          Array.isArray(badBody.issues) &&
          badBody.issues.length > 0 &&
          goodBodyRes.status === 200 &&
          badQueryRes.status === 400 &&
          goodQueryRes.status === 200,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      globalThis.fetch = origFetch;
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ADAPTERS);
    }
    const obs = trace.find((o) => o.checkpoint === "adapters")?.value;
    if (!obs) {
      return violation("adapters", "missing adapters observation", L_ADAPTERS);
    }
    return differs("adapters", L_ADAPTERS, obs, owed) ?? pass;
  },
});
