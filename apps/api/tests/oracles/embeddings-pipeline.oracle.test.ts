/**
 * This oracle owns vector search (`src/embeddings/search.ts`), metric state repository
 * (`src/embeddings/repository.ts`), and embedding/similarity/metric usecases
 * (`embed-posts.ts`, `find-similar.ts`, `refresh-metric.ts`).
 *
 * ```ts
 * searchSimilarPosts({ db, z, metric, limit, candidates, exclude }) // -> finite-score hits | [] (on 0-norm query)
 * readMetricState / loadMetric                                      // -> reject corrupt byteLength with EmbeddingMetricError
 * embedPosts / findSimilarPosts / searchPostsByText                 // -> reject missing/wrong-dim vectors with EmbeddingRequestError
 * saveProjected({ db, transform, rows })                            // -> rowsAffected count (0 when skipped by setWhere)
 * refreshEmbeddingMetric({ db, now, publish, ... })                 // -> lifecycle state transitions & dual pnorm columns
 * ```
 */
import type { InArgs, InStatement, ResultSet, TransactionMode } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { embeddingChanges, embeddingMetrics, postEmbeddings, posts, songs, users } from "db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_INPUT_DIMENSIONS } from "db/constants";
import { eq } from "drizzle-orm";
import { EmbeddingRequestError, VectorStoreError } from "../../src/embeddings/errors.ts";
import type { Metric } from "../../src/embeddings/metric.ts";
import type { Transform } from "../../src/embeddings/transform.ts";
import type { Embedder, VectorStore } from "../../src/embeddings/vector-store.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";
import { createGaussian } from "../helpers/random.ts";
import { memoryStore } from "../helpers/vector-store.ts";

const AUTHORITY =
  "apps/api/src/embeddings/search.ts; apps/api/src/embeddings/repository.ts; " +
  "apps/api/src/embeddings/usecases/{embed-posts,find-similar,refresh-metric}.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: reject zero/degenerate scores in search, " +
  "validate metric BLOB byte lengths, validate embedder output count and 2048-dim length, and return rowsAffected from saveProjected.";

const K = EMBEDDING_DIMENSIONS;
const D = EMBEDDING_INPUT_DIMENSIONS;
const L_SEARCH =
  "E3 searchSimilarPosts ranking, visibility, exclude filters, pnorm fallback, and zero-norm guards";
const L_USECASES =
  "E4 embedPosts/saveProjected idempotency, vector validation, cache tiers, and error values";
const L_METRIC =
  "E5 metric lifecycle transitions, grace period, change log draining, and BLOB/DB error handling";

const gauss = createGaussian(23);
const TEST_TRANSFORM: Transform = {
  model: "test-model-v1",
  a: Float32Array.from({ length: K * D }, () => gauss() * 0.02),
  b: Float32Array.from({ length: K }, () => gauss() * 0.1),
};
const ALT_TRANSFORM: Transform = {
  model: "test-model-v2",
  a: Float32Array.from({ length: K * D }, () => gauss() * 0.02),
  b: Float32Array.from({ length: K }, () => gauss() * 0.1),
};

const makeX = (seedScale = 1): Float32Array => {
  const g = createGaussian(Math.round(seedScale * 1009));
  return Float32Array.from({ length: D }, (_, i) => ((i % 13) - 6) * 0.03 * seedScale + g() * 0.2);
};

const N_FULL = K + 1;
const CLOUD_A: ReadonlyArray<Array<number>> = Array.from({ length: N_FULL }, (_, r) =>
  Array.from({ length: K }, (_, i) => 0.3 + ((r + i) % 5) * 0.04 + gauss() * (0.4 + i / K)),
);
const CLOUD_SHIFTED: ReadonlyArray<Array<number>> = Array.from({ length: 2 }, (_, r) =>
  Array.from({ length: K }, (_, i) => (i === 0 ? 50 + r * 5 : 0.3)),
);
const CLOUD_TRANSLATED: ReadonlyArray<Array<number>> = CLOUD_A.map((row) =>
  row.map((v, i) => (i === 0 ? v + 2 : v)),
);

const toBytes = (view: ArrayBufferView) =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

type LibsqlClient = Database["$client"];
type BatchStatements = Parameters<LibsqlClient["batch"]>[0];

function statementSql(stmt: BatchStatements[number]): string {
  if (typeof stmt === "string") {
    return stmt;
  }
  if (Array.isArray(stmt)) {
    return stmt[0];
  }
  return stmt.sql;
}

/**
 * Wraps `execute`: `intercept` sees the trimmed, lower-cased SQL and may throw or return a
 * canned result; when it returns undefined the original `execute` runs.
 */
function interceptExecute(
  orig: LibsqlClient["execute"],
  intercept: (sqlText: string) => ResultSet | undefined,
): LibsqlClient["execute"] {
  return async (stmt: InStatement, args?: InArgs): Promise<ResultSet> => {
    const canned = intercept(statementSql(stmt).trimStart().toLowerCase());
    if (canned !== undefined) {
      return canned;
    }
    return typeof stmt === "string" ? orig(stmt, args) : orig(stmt);
  };
}

const shortVecEmbed: Embedder = async () => [new Float32Array(10)];

const isMetricErr = (e: unknown): boolean =>
  e instanceof Error && e.name === "EmbeddingMetricError" && e.cause !== undefined;

async function withSelectGuard<T>(
  db: Database,
  maxSelects: number,
  fn: () => Promise<T>,
): Promise<T> {
  const client = db.$client;
  const origExecute = client.execute.bind(client);
  let selects = 0;
  client.execute = interceptExecute(origExecute, (sqlText) => {
    if (sqlText.startsWith("select")) {
      selects += 1;
      if (selects > maxSelects) {
        throw new Error("runaway select");
      }
    }
    return undefined;
  });
  try {
    return await fn();
  } finally {
    client.execute = origExecute;
  }
}

const K_MOM = K + 1;
const momAt = (i: number, j: number) => i * K_MOM - (i * (i - 1)) / 2 + (j - i);
function packMomentsBytes(rows: ReadonlyArray<Array<number>>): Uint8Array {
  const m = new Float64Array((K_MOM * (K_MOM + 1)) / 2);
  for (const z of rows) {
    for (let i = 0; i < K_MOM; i++) {
      const zi = i < K ? (z[i] ?? 0) : 1;
      const row = momAt(i, i) - i;
      for (let j = i; j < K_MOM; j++) {
        m[row + j] += zi * (j < K ? (z[j] ?? 0) : 1);
      }
    }
  }
  return new Uint8Array(m.buffer, m.byteOffset, m.byteLength);
}
const CLOUD_A_MOMENTS_BYTES = packMomentsBytes(CLOUD_A.slice(0, N_FULL - 3));
const SINGULAR_MOMENTS_BYTES = packMomentsBytes(Array.from({ length: N_FULL }, () => CLOUD_A[0]));

let sharedDbPromise: Promise<Database> | null = null;
async function getCleanDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  // Delete post_embeddings BEFORE embedding_changes because deleting post_embeddings fires the AFTER DELETE trigger.
  await db.$client.batch(
    [
      "DELETE FROM post_similar_cache_items",
      "DELETE FROM post_similar_caches",
      "DELETE FROM post_embeddings",
      "DELETE FROM embedding_changes",
      "DELETE FROM embedding_metrics",
      "DELETE FROM embedding_transforms",
      "DELETE FROM reports",
      "DELETE FROM post_ip_logs",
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

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return s;
};

const norm2 = (a: ArrayLike<number>): number => Math.sqrt(dot(a, a));

async function insertPostsAndEmbeddingsChunked(
  db: Database,
  rows: ReadonlyArray<{ id: string; embedding: Array<number>; model: string; userId?: string }>,
) {
  for (let i = 0; i < rows.length; i += 80) {
    const slice = rows.slice(i, i + 80);
    await db
      .insert(posts)
      .values(slice.map((r) => ({ id: r.id, userId: r.userId ?? "u1", content: r.id })));
    await db.insert(postEmbeddings).values(
      slice.map((r) => ({
        postId: r.id,
        embedding: r.embedding,
        norm: norm2(r.embedding),
        model: r.model,
      })),
    );
  }
}

// =====================================================================
// Property 1: searchSimilarPosts
// =====================================================================

type SearchCaseId =
  | "cosineWithoutMetricAndVisibility"
  | "metricRerankPnormAAndBAndFallback"
  | "zeroQueryAndDegenerateCandidates"
  | "searchDbError";

const SEARCH_CASES: ReadonlyArray<SearchCaseId> = [
  "cosineWithoutMetricAndVisibility",
  "metricRerankPnormAAndBAndFallback",
  "zeroQueryAndDegenerateCandidates",
  "searchDbError",
];

oracleProperty({
  id: "embeddings/search-similar",
  owns: ["src/embeddings/search.ts#searchSimilarPosts"],
  law: {
    statement:
      "searchSimilarPosts ranks visible public active-author posts by cosine or metric-whitened score, applies exclude filters, handles pnormA/pnormB and L2*isotropicScale fallback, returns [] on zero-norm queries and excludes zero-norm/pnorm=0 candidates (guaranteeing finite numeric scores), and converts DB faults to EmbeddingSearchError.",
    authority: AUTHORITY,
    limits:
      "Uses libSQL in-memory vector_top_k index and exact score checks against persisted F16 embeddings.",
  },
  histories: {
    enumerated: SEARCH_CASES.map((id) => ({ id })),
    states: [...SEARCH_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: SearchCaseId }, observe) => {
    try {
      const [{ searchSimilarPosts }, { toQuery }] = await Promise.all([
        import("../../src/embeddings/search.ts"),
        import("../../src/embeddings/metric.ts"),
      ]);
      const db = await getCleanDb();
      const T0 = new Date("2026-01-01T00:00:00Z");
      await db.insert(users).values([
        { id: "u1", name: "Active", email: "u1@x", publicId: "pub1" },
        { id: "u2", name: "Other", email: "u2@x", publicId: "pub2" },
        { id: "uSusp", name: "Susp", email: "s@x", publicId: "pubS", suspendedAt: T0 },
        { id: "uDel", name: "Del", email: "d@x", publicId: "pubD", deletedAt: T0 },
      ]);
      await db.insert(songs).values([
        { isrc: "JPAA00000001", appleSongId: "1", fetchedAt: T0 },
        { isrc: "JPAA00000002", appleSongId: "2", fetchedAt: T0 },
      ]);

      const basisVec = (dim: number, val = 1) =>
        Array.from({ length: K }, (_, i) => (i === dim ? val : i === 0 ? 0.1 : 0));

      if (h.id === "cosineWithoutMetricAndVisibility") {
        await db.insert(posts).values([
          { id: "pSelf", userId: "u1", content: "self", songIsrc: "JPAA00000001" },
          { id: "pSameSong", userId: "u2", content: "same", songIsrc: "JPAA00000001" },
          { id: "pOtherSong", userId: "u2", content: "other", songIsrc: "JPAA00000002" },
          { id: "pNullSong", userId: "u2", content: "nullsong", songIsrc: null },
          { id: "pPriv", userId: "u1", content: "priv", visibility: "private" },
          { id: "pHid", userId: "u1", content: "hid", hiddenAt: T0 },
          { id: "pDel", userId: "u1", content: "del", deletedAt: T0 },
          { id: "pSuspAuth", userId: "uSusp", content: "susp" },
          { id: "pDelAuth", userId: "uDel", content: "delA" },
        ]);
        const vMap = {
          pSelf: basisVec(0, 1.0),
          pOtherSong: Array.from({ length: K }, (_, i) => (i === 0 ? 0.9 : i === 1 ? 0.2 : 0)),
          pNullSong: Array.from({ length: K }, (_, i) => (i === 0 ? 0.6 : i === 2 ? 0.8 : 0)),
          pSameSong: Array.from({ length: K }, (_, i) => (i === 0 ? 0.95 : i === 3 ? 0.05 : 0)),
          pPriv: basisVec(0, 1.0),
          pHid: basisVec(0, 1.0),
          pDel: basisVec(0, 1.0),
          pSuspAuth: basisVec(0, 1.0),
          pDelAuth: basisVec(0, 1.0),
        };
        await db.insert(postEmbeddings).values(
          Object.entries(vMap).map(([postId, embedding]) => ({
            postId,
            embedding,
            norm: norm2(embedding),
            model: "m",
          })),
        );

        const q = basisVec(0, 1.0);
        const exWithIsrc = await searchSimilarPosts({
          db,
          z: q,
          metric: null,
          limit: 10,
          candidates: 20,
          exclude: { postId: "pSelf", songIsrc: "JPAA00000001" },
        });
        const exNullIsrc = await searchSimilarPosts({
          db,
          z: q,
          metric: null,
          limit: 1,
          candidates: 20,
          exclude: { postId: "pSelf", songIsrc: null },
        });
        const noExclude = await searchSimilarPosts({
          db,
          z: q,
          metric: null,
          limit: 10,
          candidates: 20,
        });

        observe("search", {
          ok:
            !(exWithIsrc instanceof Error) &&
            exWithIsrc.map((r) => r.postId).join(",") === "pOtherSong,pNullSong" &&
            exWithIsrc[0].score > exWithIsrc[1].score &&
            !(exNullIsrc instanceof Error) &&
            exNullIsrc.length === 1 &&
            exNullIsrc[0].postId === "pSameSong" &&
            !(noExclude instanceof Error) &&
            noExclude.length === 4,
        });
        return;
      }

      if (h.id === "metricRerankPnormAAndBAndFallback") {
        await db.insert(posts).values([
          { id: "pA", userId: "u1", content: "a" },
          { id: "pB", userId: "u1", content: "b" },
          { id: "pFallback", userId: "u1", content: "f" },
        ]);
        const mean = Float32Array.from({ length: K }, (_, i) => (i === 0 ? 0.5 : 0));
        const precision = new Float32Array(K * K);
        for (let i = 0; i < K; i++) {
          precision[i * K + i] = i === 0 ? 4 : 1;
        }

        const zA = Array.from({ length: K }, (_, i) => (i === 0 ? 1.5 : 0.2));
        const zB = Array.from({ length: K }, (_, i) => (i === 0 ? 0.5 : 1.0));
        const zF = Array.from({ length: K }, (_, i) => (i === 0 ? 0.7 : 0.4));

        const pnormOf = (z: Array<number>) => {
          const d0 = z[0] - mean[0];
          let s = 4 * d0 * d0;
          for (let i = 1; i < K; i++) {
            s += (z[i] - mean[i]) ** 2;
          }
          return Math.sqrt(s);
        };

        // pnormA populated for all, pnormB omitted for pFallback to exercise COALESCE fallback
        await db.insert(postEmbeddings).values([
          {
            postId: "pA",
            embedding: zA,
            norm: norm2(zA),
            pnormA: pnormOf(zA),
            pnormB: pnormOf(zA),
            model: "m",
          },
          {
            postId: "pB",
            embedding: zB,
            norm: norm2(zB),
            pnormA: pnormOf(zB),
            pnormB: pnormOf(zB),
            model: "m",
          },
          {
            postId: "pFallback",
            embedding: zF,
            norm: norm2(zF),
            pnormA: pnormOf(zF),
            pnormB: null,
            model: "m",
          },
        ]);

        const storedRows = await db.select().from(postEmbeddings);
        const byId = new Map(storedRows.map((r) => [r.postId, r]));

        const zQuery = Array.from({ length: K }, (_, i) => (i === 0 ? 1.2 : 0.5));
        const metricA: Metric = { version: 1, mean, precision, pnormColumn: "pnormA" };
        const metricB: Metric = { version: 2, mean, precision, pnormColumn: "pnormB" };
        const qInfo = toQuery(zQuery, metricB);

        const resA = await searchSimilarPosts({
          db,
          z: zQuery,
          metric: metricA,
          limit: 10,
          candidates: 20,
        });
        const resB = await searchSimilarPosts({
          db,
          z: zQuery,
          metric: metricB,
          limit: 10,
          candidates: 20,
        });

        const expScore = (postId: string, useCol: "pnormA" | "pnormB") => {
          const row = byId.get(postId)!;
          const centered = row.embedding.map((v, i) => v - mean[i]);
          const denom =
            useCol === "pnormA"
              ? row.pnormA!
              : (row.pnormB ?? norm2(centered) * qInfo.isotropicScale);
          return dot(centered, qInfo.u) / denom;
        };

        const checkScores = (
          hits: Array<{ postId: string; score: number }>,
          col: "pnormA" | "pnormB",
        ) =>
          hits.length === 3 &&
          hits.every((hit) => Math.abs(hit.score - expScore(hit.postId, col)) < 1e-2);

        observe("search", {
          ok:
            !(resA instanceof Error) &&
            !(resB instanceof Error) &&
            checkScores(resA, "pnormA") &&
            checkScores(resB, "pnormB") &&
            resA.find((h) => h.postId === "pFallback")!.score !==
              resB.find((h) => h.postId === "pFallback")!.score,
        });
        return;
      }

      if (h.id === "zeroQueryAndDegenerateCandidates") {
        await db.insert(posts).values([
          { id: "pValid", userId: "u1", content: "valid" },
          { id: "pZeroVec", userId: "u1", content: "zero" },
          { id: "pAtMean", userId: "u1", content: "atMean" },
        ]);
        const mean = Float32Array.from({ length: K }, (_, i) => (i === 0 ? 0.5 : 0));
        const precision = new Float32Array(K * K);
        for (let i = 0; i < K; i++) {
          precision[i * K + i] = 1;
        }
        const metric: Metric = { version: 1, mean, precision, pnormColumn: "pnormA" };

        const zero = Array.from({ length: K }, () => 0);
        const valid = basisVec(1, 1);
        const atMean = Array.from(mean);
        await db.insert(postEmbeddings).values([
          { postId: "pValid", embedding: valid, norm: norm2(valid), pnormA: 1.1, model: "m" },
          { postId: "pZeroVec", embedding: zero, norm: 0, pnormA: norm2(atMean), model: "m" },
          { postId: "pAtMean", embedding: atMean, norm: norm2(atMean), pnormA: 0, model: "m" },
        ]);

        const nullQueryZero = await searchSimilarPosts({
          db,
          z: zero,
          metric: null,
          limit: 10,
          candidates: 20,
        });
        const metricQueryZero = await searchSimilarPosts({
          db,
          z: zero,
          metric,
          limit: 10,
          candidates: 20,
        });
        const metricQueryMean = await searchSimilarPosts({
          db,
          z: atMean,
          metric,
          limit: 10,
          candidates: 20,
        });
        const nullVsDegenerate = await searchSimilarPosts({
          db,
          z: valid,
          metric: null,
          limit: 10,
          candidates: 20,
        });
        const metricVsDegenerate = await searchSimilarPosts({
          db,
          z: valid,
          metric,
          limit: 10,
          candidates: 20,
        });

        observe("search", {
          ok:
            Array.isArray(nullQueryZero) &&
            nullQueryZero.length === 0 &&
            Array.isArray(metricQueryZero) &&
            metricQueryZero.length === 0 &&
            Array.isArray(metricQueryMean) &&
            metricQueryMean.length === 0 &&
            !(nullVsDegenerate instanceof Error) &&
            nullVsDegenerate.every(
              (r) => typeof r.score === "number" && Number.isFinite(r.score),
            ) &&
            !nullVsDegenerate.some((r) => r.postId === "pZeroVec") &&
            !(metricVsDegenerate instanceof Error) &&
            metricVsDegenerate.every(
              (r) => typeof r.score === "number" && Number.isFinite(r.score),
            ) &&
            !metricVsDegenerate.some((r) => r.postId === "pAtMean") &&
            metricVsDegenerate.some((r) => r.postId === "pValid"),
        });
        return;
      }

      // searchDbError (also verifies zero/mean early return avoids DB access)
      const zero = Array.from({ length: K }, () => 0);
      const mean = Float32Array.from({ length: K }, (_, i) => (i === 0 ? 0.5 : 0));
      const precision = new Float32Array(K * K);
      for (let i = 0; i < K; i++) {
        precision[i * K + i] = 1;
      }
      const metric: Metric = { version: 1, mean, precision, pnormColumn: "pnormA" };
      const boom = new Error("search boom");
      const client = db.$client;
      const origExecute = client.execute.bind(client);
      client.execute = async () => {
        throw boom;
      };
      try {
        const res = await searchSimilarPosts({
          db,
          z: basisVec(0, 1),
          metric: null,
          limit: 5,
          candidates: 20,
        });
        const zeroEarly = await searchSimilarPosts({
          db,
          z: zero,
          metric: null,
          limit: 5,
          candidates: 20,
        });
        const meanEarly = await searchSimilarPosts({
          db,
          z: Array.from(mean),
          metric,
          limit: 5,
          candidates: 20,
        });
        observe("search", {
          ok:
            Array.isArray(zeroEarly) &&
            zeroEarly.length === 0 &&
            Array.isArray(meanEarly) &&
            meanEarly.length === 0 &&
            res instanceof Error &&
            res.name === "EmbeddingSearchError" &&
            (res.cause === boom || (res.cause instanceof Error && res.cause.cause === boom)),
        });
      } finally {
        client.execute = origExecute;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_SEARCH);
    }
    const obs = trace.find((o) => o.checkpoint === "search")?.value;
    if (!obs) {
      return violation("search", "missing search observation", L_SEARCH);
    }
    return differs("search", L_SEARCH, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "searchSimilarPosts returns null score row on zero vector",
      law: L_SEARCH,
      history: { enumerated: "zeroQueryAndDegenerateCandidates" },
      corrupt: () => [{ checkpoint: "search", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 2: embedPosts / saveProjected / findSimilarPosts / searchPostsByText
// =====================================================================

type UsecaseCaseId =
  | "embedPostsAndSaveProjectedIdempotency"
  | "invalidEmbedResponsesAndErrors"
  | "findSimilarCacheTiersAndSearchByText";

const USECASE_CASES: ReadonlyArray<UsecaseCaseId> = [
  "embedPostsAndSaveProjectedIdempotency",
  "invalidEmbedResponsesAndErrors",
  "findSimilarCacheTiersAndSearchByText",
];

oracleProperty({
  id: "embeddings/embed-and-find",
  owns: [
    "src/embeddings/usecases/embed-posts.ts#saveProjected",
    "src/embeddings/usecases/embed-posts.ts#embedPosts",
    "src/embeddings/usecases/find-similar.ts#findSimilarPosts",
    "src/embeddings/usecases/find-similar.ts#searchPostsByText",
  ],
  law: {
    statement:
      "embedPosts short-circuits on [], stores x when transform is null, projects/saves when present; saveProjected skips existing same-model rows returning rowsAffected count (0 when skipped) and replaces different-model rows resetting pnormA/pnormB; embedder count/dimension mismatches yield EmbeddingRequestError without writes; findSimilarPosts uses post_embeddings -> vector store -> embedder tiers and respects includeSameSong; DB/store/embedder errors propagate as values.",
    authority: AUTHORITY,
    limits: "Uses stubbed Embedder and in-memory VectorStore.",
  },
  histories: {
    enumerated: USECASE_CASES.map((id) => ({ id })),
    states: [...USECASE_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: UsecaseCaseId }, observe) => {
    try {
      const [{ embedPosts, saveProjected }, { findSimilarPosts, searchPostsByText }, { project }] =
        await Promise.all([
          import("../../src/embeddings/usecases/embed-posts.ts"),
          import("../../src/embeddings/usecases/find-similar.ts"),
          import("../../src/embeddings/transform.ts"),
        ]);
      const db = await getCleanDb();
      const T0 = new Date("2026-01-01T00:00:00Z");
      await db.insert(users).values([
        { id: "u1", name: "Alice", email: "a@x", publicId: "pub1" },
        { id: "u2", name: "Bob", email: "b@x", publicId: "pub2" },
      ]);
      await db.insert(songs).values([
        { isrc: "JPAA00000001", appleSongId: "1", fetchedAt: T0 },
        { isrc: "JPAA00000002", appleSongId: "2", fetchedAt: T0 },
      ]);
      await db.insert(posts).values([
        { id: "p1", userId: "u1", content: "one", songIsrc: "JPAA00000001" },
        { id: "p2", userId: "u2", content: "two", songIsrc: "JPAA00000001" },
        { id: "p3", userId: "u2", content: "three", songIsrc: "JPAA00000002" },
      ]);

      if (h.id === "embedPostsAndSaveProjectedIdempotency") {
        let embedCalls = 0;
        const { rows, store } = memoryStore();
        const emptyRes = await embedPosts({
          db,
          embed: async () => {
            embedCalls += 1;
            return [];
          },
          store,
          transform: TEST_TRANSFORM,
          posts: [],
        });
        const saveEmpty = await saveProjected({ db, transform: TEST_TRANSFORM, rows: [] });

        const x1 = makeX(1);
        const x2 = makeX(2);
        const noTrans = await embedPosts({
          db,
          embed: async () => [x1],
          store,
          transform: null,
          posts: [{ id: "p1", content: "one" }],
        });
        const afterNoTrans = await db.select().from(postEmbeddings);

        let seenTexts: Array<string> = [];
        const withTrans = await embedPosts({
          db,
          embed: async (texts) => {
            seenTexts = texts;
            return [x1, x2];
          },
          store,
          transform: TEST_TRANSFORM,
          posts: [
            { id: "p1", content: "one" },
            { id: "p2", content: "two" },
          ],
        });
        await db
          .update(postEmbeddings)
          .set({ pnormA: 1.5, pnormB: 2.5, updatedAt: T0 })
          .where(eq(postEmbeddings.postId, "p1"));

        const x5 = makeX(5);
        const repeatSameModel = await saveProjected({
          db,
          transform: TEST_TRANSFORM,
          rows: [{ postId: "p1", x: x5 }],
        });
        const [p1AfterRepeat] = await db
          .select()
          .from(postEmbeddings)
          .where(eq(postEmbeddings.postId, "p1"));

        const updateDiffModel = await saveProjected({
          db,
          transform: ALT_TRANSFORM,
          rows: [{ postId: "p1", x: x5 }],
        });
        const [p1AfterUpgrade] = await db
          .select()
          .from(postEmbeddings)
          .where(eq(postEmbeddings.postId, "p1"));
        const expUpgraded = project(ALT_TRANSFORM, x5);

        observe("usecase", {
          ok:
            embedCalls === 0 &&
            seenTexts.join(",") === "one,two" &&
            rows.size === 2 &&
            !(emptyRes instanceof Error) &&
            emptyRes.stored === 0 &&
            emptyRes.projected === 0 &&
            saveEmpty === 0 &&
            !(noTrans instanceof Error) &&
            noTrans.stored === 1 &&
            noTrans.projected === 0 &&
            afterNoTrans.length === 0 &&
            !(withTrans instanceof Error) &&
            withTrans.stored === 2 &&
            withTrans.projected === 2 &&
            repeatSameModel === 0 &&
            p1AfterRepeat?.pnormA === 1.5 &&
            p1AfterRepeat?.pnormB === 2.5 &&
            p1AfterRepeat?.updatedAt.getTime() === T0.getTime() &&
            p1AfterRepeat?.model === TEST_TRANSFORM.model &&
            updateDiffModel === 1 &&
            p1AfterUpgrade?.model === ALT_TRANSFORM.model &&
            p1AfterUpgrade?.pnormA === null &&
            p1AfterUpgrade?.pnormB === null &&
            p1AfterUpgrade?.updatedAt.getTime() !== T0.getTime() &&
            p1AfterUpgrade?.embedding.length === K &&
            Math.abs(p1AfterUpgrade.embedding[0] - expUpgraded.z[0]) < 1e-2 &&
            Math.abs(p1AfterUpgrade.embedding[0] - p1AfterRepeat.embedding[0]) > 1e-3 &&
            Math.abs(p1AfterUpgrade.norm - expUpgraded.norm) < 1e-4,
        });
        return;
      }

      if (h.id === "invalidEmbedResponsesAndErrors") {
        const { rows, store } = memoryStore();
        const missingVecEmbed: Embedder = async () => [makeX(1)];
        const aiBoom = new EmbeddingRequestError({ cause: new Error("ai down") });
        const failingEmbed: Embedder = async () => aiBoom;

        const epShort = await embedPosts({
          db,
          embed: shortVecEmbed,
          store,
          transform: TEST_TRANSFORM,
          posts: [{ id: "p1", content: "one" }],
        });
        const epMissing = await embedPosts({
          db,
          embed: missingVecEmbed,
          store,
          transform: TEST_TRANSFORM,
          posts: [
            { id: "p1", content: "one" },
            { id: "p2", content: "two" },
          ],
        });
        const epFail = await embedPosts({
          db,
          embed: failingEmbed,
          store,
          transform: TEST_TRANSFORM,
          posts: [{ id: "p1", content: "one" }],
        });

        const fsShort = await findSimilarPosts({
          db,
          embed: shortVecEmbed,
          store,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });
        const fsFail = await findSimilarPosts({
          db,
          embed: failingEmbed,
          store,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });
        const sbShort = await searchPostsByText({
          db,
          embed: shortVecEmbed,
          transform: TEST_TRANSFORM,
          text: "hello",
          excludeUserId: "u1",
          limit: 5,
        });
        const sbFail = await searchPostsByText({
          db,
          embed: failingEmbed,
          transform: TEST_TRANSFORM,
          text: "hello",
          excludeUserId: "u1",
          limit: 5,
        });

        const putBoom = new VectorStoreError({ cause: new Error("put fail") });
        const getBoom = new VectorStoreError({ cause: new Error("get fail") });
        const failPutStore: VectorStore = {
          put: async () => putBoom,
          get: async () => new Map(),
        };
        const failGetStore: VectorStore = {
          put: async () => null,
          get: async () => getBoom,
        };
        const epStoreErr = await embedPosts({
          db,
          embed: async () => [makeX(1)],
          store: failPutStore,
          transform: TEST_TRANSFORM,
          posts: [{ id: "p1", content: "one" }],
        });
        const fsGetErr = await findSimilarPosts({
          db,
          embed: async () => [makeX(1)],
          store: failGetStore,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });
        const fsPutErr = await findSimilarPosts({
          db,
          embed: async () => [makeX(1)],
          store: failPutStore,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });

        const client = db.$client;
        const origExecute = client.execute.bind(client);
        const origBatch = client.batch.bind(client);
        const dbBoom = new Error("save boom");
        client.batch = async () => {
          throw dbBoom;
        };
        const epDbErr = await embedPosts({
          db,
          embed: async () => [makeX(1)],
          store: memoryStore().store,
          transform: TEST_TRANSFORM,
          posts: [{ id: "p1", content: "one" }],
        });
        const fsSaveDbErr = await findSimilarPosts({
          db,
          embed: async () => [makeX(1)],
          store: memoryStore().store,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });
        client.execute = async () => {
          throw dbBoom;
        };
        const fsReadDbErr = await findSimilarPosts({
          db,
          embed: async () => [makeX(1)],
          store: memoryStore().store,
          transform: TEST_TRANSFORM,
          post: { id: "p1", content: "one", songIsrc: null },
          includeSameSong: true,
          limit: 5,
        });
        client.execute = origExecute;
        client.batch = origBatch;

        observe("usecase", {
          ok:
            rows.size === 0 &&
            (await db.select().from(postEmbeddings)).length === 0 &&
            epShort instanceof Error &&
            epShort.name === "EmbeddingRequestError" &&
            epShort.cause instanceof Error &&
            epMissing instanceof Error &&
            epMissing.name === "EmbeddingRequestError" &&
            epMissing.cause instanceof Error &&
            epFail === aiBoom &&
            fsShort instanceof Error &&
            fsShort.name === "EmbeddingRequestError" &&
            fsFail === aiBoom &&
            sbShort instanceof Error &&
            sbShort.name === "EmbeddingRequestError" &&
            sbFail === aiBoom &&
            epStoreErr === putBoom &&
            fsGetErr === getBoom &&
            fsPutErr === putBoom &&
            epDbErr instanceof Error &&
            epDbErr.name === "EmbeddingSaveError" &&
            epDbErr.message.includes("p1") &&
            epDbErr.cause === dbBoom &&
            fsSaveDbErr instanceof Error &&
            fsSaveDbErr.name === "EmbeddingSaveError" &&
            fsReadDbErr instanceof Error &&
            fsReadDbErr.name === "EmbeddingSaveError" &&
            fsReadDbErr.message.includes("p1") &&
            (fsReadDbErr.cause === dbBoom ||
              (fsReadDbErr.cause instanceof Error && fsReadDbErr.cause.cause === dbBoom)),
        });
        return;
      }

      // findSimilarCacheTiersAndSearchByText
      const { rows, store } = memoryStore();
      const x1 = makeX(1);
      const x2 = makeX(1.2);
      const x3 = makeX(3);

      // Seed p2 & p3 in DB; seed stale ALT_TRANSFORM model row for p1 and real x1 in D1 (Tier 2 must ignore stale model)
      await embedPosts({
        db,
        embed: async () => [x2, x3],
        store,
        transform: TEST_TRANSFORM,
        posts: [
          { id: "p2", content: "two" },
          { id: "p3", content: "three" },
        ],
      });
      const staleP1 = project(ALT_TRANSFORM, x3);
      await db.insert(postEmbeddings).values({
        postId: "p1",
        embedding: staleP1.z,
        norm: staleP1.norm,
        model: ALT_TRANSFORM.model,
      });
      await store.put([{ postId: "p1", x: x1 }]);

      let getCalls = 0;
      let putCalls = 0;
      let embedCalls = 0;
      const x4 = makeX(4);
      const spyStore: VectorStore = {
        get: async (ids) => {
          getCalls += 1;
          return store.get(ids);
        },
        put: async (items) => {
          putCalls += 1;
          return store.put(items);
        },
      };
      const spyEmbed: Embedder = async (texts) => {
        embedCalls += 1;
        return texts.map(() => x4);
      };

      // Tier 2 (D1 hit): skips embed & put, writes projected p1 to DB, excludes p2 when includeSameSong=false
      const t2Excl = await findSimilarPosts({
        db,
        embed: spyEmbed,
        store: spyStore,
        transform: TEST_TRANSFORM,
        post: { id: "p1", content: "one", songIsrc: "JPAA00000001" },
        includeSameSong: false,
        limit: 10,
      });
      const tier2StatsOk = getCalls === 1 && putCalls === 0 && embedCalls === 0;

      // Tier 1 (DB hit after Tier 2 persisted p1): skips store.get, store.put, and embed
      getCalls = 0;
      const t1Incl = await findSimilarPosts({
        db,
        embed: spyEmbed,
        store: spyStore,
        transform: TEST_TRANSFORM,
        post: { id: "p1", content: "one", songIsrc: "JPAA00000001" },
        includeSameSong: true,
        limit: 10,
      });
      const tier1StatsOk = getCalls === 0 && putCalls === 0 && embedCalls === 0;

      // Tier 3 (uncached post p4): calls store.get, embed, store.put, saves to DB
      await db.insert(posts).values({ id: "p4", userId: "u1", content: "four" });
      const t3 = await findSimilarPosts({
        db,
        embed: spyEmbed,
        store: spyStore,
        transform: TEST_TRANSFORM,
        post: { id: "p4", content: "four", songIsrc: null },
        includeSameSong: false,
        limit: 10,
      });
      const cachedP4 = rows.get("p4");
      const tier3StatsOk =
        getCalls === 1 &&
        putCalls === 1 &&
        embedCalls === 1 &&
        cachedP4 instanceof Float32Array &&
        cachedP4.length === D &&
        cachedP4[0] === x4[0];

      const textHits = await searchPostsByText({
        db,
        embed: async () => [x2],
        transform: TEST_TRANSFORM,
        text: "search text",
        excludeUserId: "uNobody",
        limit: 5,
      });

      observe("usecase", {
        ok:
          tier2StatsOk &&
          !(t2Excl instanceof Error) &&
          t2Excl.map((r) => r.postId).join(",") === "p3" &&
          tier1StatsOk &&
          !(t1Incl instanceof Error) &&
          t1Incl.some((r) => r.postId === "p2") &&
          !t1Incl.some((r) => r.postId === "p1") &&
          tier3StatsOk &&
          !(t3 instanceof Error) &&
          !t3.some((r) => r.postId === "p4") &&
          !(textHits instanceof Error) &&
          textHits[0]?.postId === "p2",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_USECASES);
    }
    const obs = trace.find((o) => o.checkpoint === "usecase")?.value;
    if (!obs) {
      return violation("usecase", "missing usecase observation", L_USECASES);
    }
    return differs("usecase", L_USECASES, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "saveProjected reports rows.length instead of 0 on conflict skip",
      law: L_USECASES,
      history: { enumerated: "embedPostsAndSaveProjectedIdempotency" },
      corrupt: () => [{ checkpoint: "usecase", value: { ok: false } }],
    },
    {
      name: "embedPosts silently substitutes empty Float32Array on short vector",
      law: L_USECASES,
      history: { enumerated: "invalidEmbedResponsesAndErrors" },
      corrupt: () => [{ checkpoint: "usecase", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 3: refreshEmbeddingMetric & metric repository
// =====================================================================

type MetricCaseId =
  | "refreshLifecycleStates"
  | "boundaryAndEdgeBranches"
  | "corruptBlobsAndDbFaults";
const METRIC_CASES: ReadonlyArray<MetricCaseId> = [
  "refreshLifecycleStates",
  "boundaryAndEdgeBranches",
  "corruptBlobsAndDbFaults",
];

oracleProperty({
  id: "embeddings/metric-lifecycle-and-repo",
  owns: [
    "src/embeddings/repository.ts#readMetricState",
    "src/embeddings/repository.ts#consumeChanges",
    "src/embeddings/repository.ts#writePnorms",
    "src/embeddings/repository.ts#publishMetric",
    "src/embeddings/repository.ts#loadMetric",
    "src/embeddings/usecases/refresh-metric.ts#refreshEmbeddingMetric",
  ],
  law: {
    statement:
      "refreshEmbeddingMetric aggregates differential embedding_changes across models, withholds metric when publish=false or count<minCount or singular covariance, alternates pnormA/pnormB preserving updatedAt while filling missing rows inside grace period, respects exact graceMs/threshold boundaries, and readMetricState/loadMetric/repository helpers return EmbeddingMetricError (without throwing RangeError) on corrupt BLOB lengths or DB faults.",
    authority: AUTHORITY,
    limits: "Uses minCount=260 against full-rank 256-dim data and fault-injected DB calls.",
  },
  histories: {
    enumerated: METRIC_CASES.map((id) => ({ id })),
    states: [...METRIC_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: MetricCaseId }, observe) => {
    try {
      const [
        { consumeChanges, loadMetric, publishMetric, readMetricState, writePnorms },
        { emptyMoments, momentsCount, toGeometry },
        { refreshEmbeddingMetric },
      ] = await Promise.all([
        import("../../src/embeddings/repository.ts"),
        import("../../src/embeddings/statistics.ts"),
        import("../../src/embeddings/usecases/refresh-metric.ts"),
      ]);
      const db = await getCleanDb();
      const T0 = new Date("2026-01-01T00:00:00Z");
      const MODEL = "m-test";
      const OTHER_MODEL = "00-other-model";
      await db.insert(users).values([
        { id: "u1", name: "Alice", email: "a@x", publicId: "pub1" },
        { id: "u2", name: "Bob", email: "b@x", publicId: "pub2" },
      ]);

      if (h.id === "refreshLifecycleStates") {
        await withSelectGuard(db, 100, async () => {
          await db
            .insert(embeddingMetrics)
            .values({ model: OTHER_MODEL, moments: toBytes(emptyMoments()) });

          // 1) Insufficient rows & precomputed singular moments
          await insertPostsAndEmbeddingsChunked(
            db,
            Array.from({ length: 3 }, (_, i) => ({
              id: `init_${i}`,
              embedding: CLOUD_A[i],
              model: MODEL,
            })),
          );
          const pubOff = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: false,
          });
          const pubDisabledOk =
            !(pubOff instanceof Error) &&
            pubOff.model === MODEL &&
            pubOff.refreshed === false &&
            pubOff.reason === "publish_disabled" &&
            pubOff.consumed === 3 &&
            pubOff.count === 3 &&
            pubOff.version === 0 &&
            (await loadMetric({ db, model: MODEL })) === null;

          const tooFew = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: true,
          });
          const tooFewOk =
            !(tooFew instanceof Error) &&
            tooFew.model === MODEL &&
            tooFew.version === 0 &&
            tooFew.refreshed === false &&
            tooFew.reason === "not_enough_rows" &&
            tooFew.filled === 0;

          // Seed singular moments with count >= minCount (257 identical vectors -> toGeometry returns null)
          await db
            .update(embeddingMetrics)
            .set({ moments: SINGULAR_MOMENTS_BYTES })
            .where(eq(embeddingMetrics.model, MODEL));
          const singularRes = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: true,
          });
          const singularOk =
            !(singularRes instanceof Error) &&
            singularRes.refreshed === false &&
            singularRes.reason === "not_enough_rows" &&
            singularRes.count === N_FULL;

          // Seed decoy OTHER_MODEL + full-rank moments for 254 rows + insert 3 posts (= 257 total) at fixed updatedAt T0
          await getCleanDb();
          await db
            .insert(users)
            .values({ id: "u1", name: "Alice", email: "a@x", publicId: "pub1" });
          await db.insert(embeddingMetrics).values([
            { model: OTHER_MODEL, moments: toBytes(emptyMoments()) },
            { model: MODEL, moments: CLOUD_A_MOMENTS_BYTES },
          ]);
          await insertPostsAndEmbeddingsChunked(db, [
            { id: "p_other_model", embedding: CLOUD_A[0], model: OTHER_MODEL },
          ]);
          await insertPostsAndEmbeddingsChunked(
            db,
            CLOUD_A.slice(N_FULL - 3).map((embedding, i) => ({
              id: `full_${i}`,
              embedding,
              model: MODEL,
            })),
          );
          await db.update(postEmbeddings).set({ updatedAt: T0 });

          const v1 = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: true,
          });
          const m1 = await loadMetric({ db, model: MODEL });
          const otherStateAfterV1 = await readMetricState({
            db,
            model: OTHER_MODEL,
            emptyMoments: emptyMoments(),
          });
          const [otherPostRow] = await db
            .select({ pnormA: postEmbeddings.pnormA, pnormB: postEmbeddings.pnormB })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "p_other_model"));
          const [sampleRow1] = await db
            .select({
              pnormA: postEmbeddings.pnormA,
              pnormB: postEmbeddings.pnormB,
              updatedAt: postEmbeddings.updatedAt,
            })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "full_0"));
          const v1Ok =
            !(v1 instanceof Error) &&
            v1.refreshed === true &&
            v1.version === 1 &&
            v1.written === 3 &&
            !(m1 instanceof Error) &&
            m1 !== null &&
            m1.version === 1 &&
            m1.pnormColumn === "pnormA" &&
            m1.mean instanceof Float32Array &&
            m1.mean.length === K &&
            Number.isFinite(m1.mean[0]) &&
            m1.precision instanceof Float32Array &&
            m1.precision.length === K * K &&
            m1.precision[0] > 0 &&
            !(otherStateAfterV1 instanceof Error) &&
            otherStateAfterV1.version === 0 &&
            otherStateAfterV1.mean === null &&
            otherPostRow?.pnormA === null &&
            otherPostRow?.pnormB === null &&
            typeof sampleRow1?.pnormA === "number" &&
            sampleRow1.pnormB === null &&
            sampleRow1.updatedAt.getTime() === T0.getTime();

          // Small change (0 new changes + 1 foreign change from p_other_model already drained in v1? Clear change log if needed)
          const small = await refreshEmbeddingMetric({
            db,
            now: new Date(T0.getTime() + 2000),
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: true,
          });
          const smallOk =
            !(small instanceof Error) &&
            small.refreshed === false &&
            small.reason === "small_change";

          // Within grace period: add 2 shifted posts + foreign model change log row -> fills onlyMissing pnormA, drains all changes without counting foreign change
          await insertPostsAndEmbeddingsChunked(
            db,
            CLOUD_SHIFTED.map((embedding, i) => ({ id: `late_${i}`, embedding, model: MODEL })),
          );
          await db.insert(embeddingChanges).values({
            sign: 1,
            embedding: CLOUD_A[0],
            model: OTHER_MODEL,
          });
          const graceRes = await refreshEmbeddingMetric({
            db,
            now: new Date(T0.getTime() + 500),
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.05,
            publish: true,
          });
          const otherStateAfterGrace = await readMetricState({
            db,
            model: OTHER_MODEL,
            emptyMoments: emptyMoments(),
          });
          const [lateRow] = await db
            .select({ pnormA: postEmbeddings.pnormA })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "late_0"));
          const graceOk =
            !(graceRes instanceof Error) &&
            graceRes.model === MODEL &&
            graceRes.version === 1 &&
            graceRes.refreshed === false &&
            graceRes.reason === "grace_period" &&
            graceRes.consumed === 3 &&
            graceRes.count === N_FULL + 2 &&
            graceRes.filled === 2 &&
            !(otherStateAfterGrace instanceof Error) &&
            momentsCount(otherStateAfterGrace.moments) === 0 &&
            (await db.select().from(embeddingChanges)).length === 0 &&
            typeof lateRow?.pnormA === "number" &&
            lateRow.pnormA > 0;

          // Exact graceMs boundary (T0 + 1000) -> flips pnorm_a -> pnorm_b, also fills row inserted mid-sweep
          await db
            .insert(posts)
            .values({ id: "00_late_inflight", userId: "u1", content: "inflight" });
          const client = db.$client;
          const origBatch = client.batch.bind(client);
          let injectedInFlight = false;
          client.batch = async (stmts: BatchStatements, m?: TransactionMode) => {
            const res = await origBatch(stmts, m);
            if (!injectedInFlight) {
              injectedInFlight = true;
              client.batch = origBatch;
              await db.insert(postEmbeddings).values({
                postId: "00_late_inflight",
                embedding: CLOUD_A[1],
                norm: norm2(CLOUD_A[1]),
                model: MODEL,
              });
            }
            return res;
          };
          let v2: Awaited<ReturnType<typeof refreshEmbeddingMetric>>;
          try {
            v2 = await refreshEmbeddingMetric({
              db,
              now: new Date(T0.getTime() + 1000),
              model: MODEL,
              minCount: N_FULL,
              graceMs: 1000,
              threshold: 0.05,
              publish: true,
            });
          } finally {
            client.batch = origBatch;
          }
          const m2 = await loadMetric({ db, model: MODEL });
          const [full0AfterV2] = await db
            .select({ pnormB: postEmbeddings.pnormB, updatedAt: postEmbeddings.updatedAt })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "full_0"));
          const [late0AfterV2] = await db
            .select({ pnormB: postEmbeddings.pnormB })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "late_0"));
          const [inflightRow] = await db
            .select({ pnormB: postEmbeddings.pnormB })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "00_late_inflight"));
          const v2Ok =
            !(v2 instanceof Error) &&
            v2.refreshed === true &&
            v2.version === 2 &&
            v2.written === 6 &&
            !(m2 instanceof Error) &&
            m2 !== null &&
            m2.version === 2 &&
            m2.pnormColumn === "pnormB" &&
            full0AfterV2?.updatedAt.getTime() === T0.getTime() &&
            typeof full0AfterV2?.pnormB === "number" &&
            full0AfterV2.pnormB > 0 &&
            typeof late0AfterV2?.pnormB === "number" &&
            Math.abs(full0AfterV2.pnormB - late0AfterV2.pnormB) > 1e-3 &&
            typeof inflightRow?.pnormB === "number" &&
            inflightRow.pnormB > 0;

          // v3 flips pnorm_b -> pnorm_a (already non-null on existing rows), proving onlyMissing=false overwrites
          await insertPostsAndEmbeddingsChunked(
            db,
            CLOUD_TRANSLATED.slice(0, 3).map((embedding, i) => ({
              id: `tr_${i}`,
              embedding,
              model: MODEL,
            })),
          );
          const v3 = await refreshEmbeddingMetric({
            db,
            now: new Date(T0.getTime() + 2000),
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1000,
            threshold: 0.01,
            publish: true,
          });
          const [full0AfterV3] = await db
            .select({ pnormA: postEmbeddings.pnormA })
            .from(postEmbeddings)
            .where(eq(postEmbeddings.postId, "full_0"));
          const v3Ok =
            !(v3 instanceof Error) &&
            v3.refreshed === true &&
            v3.version === 3 &&
            v3.written >= 6 &&
            typeof full0AfterV3?.pnormA === "number" &&
            Math.abs(full0AfterV3.pnormA - sampleRow1.pnormA!) > 1e-6;

          // Multi-chunk consumeChanges (> CHUNK = 1000) ensures lte(seq, last.seq) deletes only current batch
          const manyChanges = Array.from({ length: 1001 }, () => ({
            sign: 1,
            embedding: CLOUD_A[0],
            model: OTHER_MODEL,
          }));
          for (let i = 0; i < manyChanges.length; i += 150) {
            await db.insert(embeddingChanges).values(manyChanges.slice(i, i + 150));
          }
          const drained1001 = await consumeChanges({ db, model: MODEL, moments: emptyMoments() });

          observe("metric", {
            ok:
              pubDisabledOk &&
              tooFewOk &&
              singularOk &&
              v1Ok &&
              smallOk &&
              graceOk &&
              v2Ok &&
              v3Ok &&
              drained1001 === 1001,
          });
        });
        return;
      }

      if (h.id === "boundaryAndEdgeBranches") {
        await withSelectGuard(db, 80, async () => {
          const momA = packMomentsBytes(CLOUD_A);
          const momAF64 = new Float64Array(
            momA.buffer.slice(momA.byteOffset, momA.byteOffset + momA.byteLength),
          );
          const geomA = toGeometry(momAF64)!;
          const meanBytesA = toBytes(Float32Array.from(geomA.mean));
          const precBytesA = toBytes(Float32Array.from(geomA.precision));

          // Other model inserted first (version 99) -> readMetricState(MODEL) still picks MODEL (version 0)
          await db
            .insert(embeddingMetrics)
            .values({ model: OTHER_MODEL, version: 99, moments: toBytes(emptyMoments()) });
          const stModel = await readMetricState({ db, model: MODEL, emptyMoments: emptyMoments() });
          const modelFilterOk = !(stModel instanceof Error) && stModel.version === 0;

          // L74 guards: (version===0, mean, precision), (version>0, null, precision), (version>0, mean, null)
          await insertPostsAndEmbeddingsChunked(db, [
            { id: "b0", embedding: CLOUD_A[0], model: MODEL },
          ]);
          await db.delete(embeddingChanges);

          await db
            .update(embeddingMetrics)
            .set({ version: 0, mean: meanBytesA, precision: precBytesA })
            .where(eq(embeddingMetrics.model, MODEL));
          const rV0 = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: 9999,
            graceMs: 0,
            threshold: 0.05,
            publish: true,
          });

          await db
            .update(embeddingMetrics)
            .set({ version: 1, mean: null, precision: precBytesA })
            .where(eq(embeddingMetrics.model, MODEL));
          const rNoMean = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: 9999,
            graceMs: 0,
            threshold: 0.05,
            publish: true,
          });

          await db
            .update(embeddingMetrics)
            .set({ version: 1, mean: meanBytesA, precision: null })
            .where(eq(embeddingMetrics.model, MODEL));
          const rNoPrec = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: 9999,
            graceMs: 0,
            threshold: 0.05,
            publish: true,
          });

          const currentGuardsOk =
            !(rV0 instanceof Error) &&
            "filled" in rV0 &&
            rV0.filled === 0 &&
            !(rNoMean instanceof Error) &&
            "filled" in rNoMean &&
            rNoMean.filled === 0 &&
            !(rNoPrec instanceof Error) &&
            "filled" in rNoPrec &&
            rNoPrec.filled === 0;

          // Threshold boundaries (< vs <= and && vs ||)
          await db
            .update(embeddingMetrics)
            .set({
              version: 1,
              moments: packMomentsBytes([...CLOUD_A, ...CLOUD_SHIFTED]),
              mean: meanBytesA,
              precision: precBytesA,
              pnormColumn: "pnorm_a",
              switchedAt: T0,
            })
            .where(eq(embeddingMetrics.model, MODEL));
          const probePrec = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 0,
            threshold: 1e9,
            publish: true,
          });
          const precBoundRes =
            !(probePrec instanceof Error) && "precisionChange" in probePrec
              ? await refreshEmbeddingMetric({
                  db,
                  now: T0,
                  model: MODEL,
                  minCount: N_FULL,
                  graceMs: 0,
                  threshold: probePrec.precisionChange,
                  publish: true,
                })
              : null;

          // Pure translation keeps precisionChange near 0 while meanShift > precisionChange
          await db
            .update(embeddingMetrics)
            .set({
              version: 1,
              moments: packMomentsBytes(CLOUD_TRANSLATED),
              mean: meanBytesA,
              precision: precBytesA,
              pnormColumn: "pnorm_a",
              switchedAt: T0,
            })
            .where(eq(embeddingMetrics.model, MODEL));
          const probeMean = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 0,
            threshold: 1e9,
            publish: true,
          });
          const meanBoundRes =
            !(probeMean instanceof Error) && "meanShift" in probeMean
              ? await refreshEmbeddingMetric({
                  db,
                  now: T0,
                  model: MODEL,
                  minCount: N_FULL,
                  graceMs: 0,
                  threshold: probeMean.meanShift,
                  publish: true,
                })
              : null;

          // L106: switchedAt === null bypasses grace_period even when graceMs is huge
          await db
            .update(embeddingMetrics)
            .set({ moments: momA, switchedAt: null })
            .where(eq(embeddingMetrics.model, MODEL));
          const nullSwitched = await refreshEmbeddingMetric({
            db,
            now: T0,
            model: MODEL,
            minCount: N_FULL,
            graceMs: 1_000_000,
            threshold: 0.001,
            publish: true,
          });

          observe("metric", {
            ok:
              modelFilterOk &&
              currentGuardsOk &&
              !(probePrec instanceof Error) &&
              "precisionChange" in probePrec &&
              probePrec.precisionChange > probePrec.meanShift &&
              precBoundRes !== null &&
              !(precBoundRes instanceof Error) &&
              precBoundRes.refreshed === true &&
              !(probeMean instanceof Error) &&
              "meanShift" in probeMean &&
              probeMean.meanShift > probeMean.precisionChange &&
              meanBoundRes !== null &&
              !(meanBoundRes instanceof Error) &&
              meanBoundRes.refreshed === true &&
              !(nullSwitched instanceof Error) &&
              nullSwitched.refreshed === true,
          });
        });
        return;
      }

      // corruptBlobsAndDbFaults
      const empty = emptyMoments();
      const loadMissingNull = (await loadMetric({ db, model: MODEL })) === null;

      await db.insert(embeddingMetrics).values({
        model: MODEL,
        version: 0,
        moments: new Uint8Array(5), // non-multiple of 8
      });
      const rBadMod8 = await readMetricState({ db, model: MODEL, emptyMoments: empty });
      await db
        .update(embeddingMetrics)
        .set({ moments: new Uint8Array(16) })
        .where(eq(embeddingMetrics.model, MODEL));
      const rBadLenMoments = await readMetricState({ db, model: MODEL, emptyMoments: empty });

      await db
        .update(embeddingMetrics)
        .set({
          version: 1,
          moments: new Uint8Array(empty.buffer, empty.byteOffset, empty.byteLength),
          mean: new Uint8Array(3), // non-multiple of 4
          precision: new Uint8Array(K * K * 4),
        })
        .where(eq(embeddingMetrics.model, MODEL));
      const rBadMean = await readMetricState({ db, model: MODEL, emptyMoments: empty });
      const lBadMean = await loadMetric({ db, model: MODEL });

      await db
        .update(embeddingMetrics)
        .set({
          mean: new Uint8Array(K * 4),
          precision: new Uint8Array(8), // multiple of 4, wrong dimension
        })
        .where(eq(embeddingMetrics.model, MODEL));
      const rBadPrec = await readMetricState({ db, model: MODEL, emptyMoments: empty });
      const lBadPrec = await loadMetric({ db, model: MODEL });

      await db.delete(embeddingMetrics).where(eq(embeddingMetrics.model, MODEL));

      const momA = packMomentsBytes(CLOUD_A);
      const momAF64 = new Float64Array(
        momA.buffer.slice(momA.byteOffset, momA.byteOffset + momA.byteLength),
      );
      const geomA = toGeometry(momAF64)!;
      const meanBytesA = toBytes(Float32Array.from(geomA.mean));
      const precBytesA = toBytes(Float32Array.from(geomA.precision));

      const boom = new Error("metric db boom");
      const runaway = new Error("runaway select");
      const client = db.$client;
      const origExecute = client.execute.bind(client);
      const origBatch = client.batch.bind(client);

      type FaultMode =
        | "execFail"
        | "batchFail"
        | "selectOnlyFail"
        | "insertMetricsFail"
        | "emptyMetricsSelect"
        | "metricsFail"
        | "changesSelectFail"
        | "fillSelectFail"
        | "writtenBatchFail"
        | "lateSelectFail"
        | "publishFail"
        | null;
      let mode: FaultMode = "execFail";
      let selectCount = 0;
      let postSelCount = 0;

      client.execute = interceptExecute(origExecute, (s) => {
        if (s.startsWith("select")) {
          selectCount += 1;
          if (selectCount > 40) {
            throw runaway;
          }
        }
        if (mode === "execFail" || (mode === "selectOnlyFail" && s.startsWith("select"))) {
          throw boom;
        }
        if (
          mode === "insertMetricsFail" &&
          s.startsWith("insert") &&
          s.includes("embedding_metrics")
        ) {
          throw boom;
        }
        if (
          mode === "emptyMetricsSelect" &&
          s.startsWith("select") &&
          s.includes("embedding_metrics")
        ) {
          return {
            columns: [],
            columnTypes: [],
            rows: [],
            rowsAffected: 0,
            lastInsertRowid: undefined,
            toJSON: () => ({}),
          };
        }
        if (mode === "metricsFail" && s.includes("embedding_metrics")) {
          throw boom;
        }
        if (
          mode === "changesSelectFail" &&
          s.startsWith("select") &&
          s.includes("embedding_changes")
        ) {
          throw boom;
        }
        if (mode === "fillSelectFail" && s.startsWith("select") && s.includes("post_embeddings")) {
          mode = null;
          throw boom;
        }
        if (mode === "lateSelectFail" && s.startsWith("select") && s.includes("post_embeddings")) {
          postSelCount += 1;
          if (postSelCount === 4) {
            throw boom;
          }
        }
        if (mode === "publishFail" && s.startsWith("update") && s.includes("embedding_metrics")) {
          throw boom;
        }
        return undefined;
      });
      client.batch = async (stmts: BatchStatements, m?: TransactionMode) => {
        if (mode === "batchFail") {
          throw boom;
        }
        if (
          mode === "writtenBatchFail" &&
          stmts.some((st) => statementSql(st).toLowerCase().includes("post_embeddings"))
        ) {
          mode = null;
          throw boom;
        }
        return origBatch(stmts, m);
      };

      try {
        const rInsErr = await readMetricState({ db, model: MODEL, emptyMoments: empty });
        const lErr = await loadMetric({ db, model: MODEL });
        const refReadErr = await refreshEmbeddingMetric({
          db,
          now: T0,
          model: MODEL,
          publish: false,
        });
        mode = "selectOnlyFail";
        const rSelErr = await readMetricState({ db, model: MODEL, emptyMoments: empty });
        const cSelErr = await consumeChanges({ db, model: MODEL, moments: emptyMoments() });
        const wSelErr = await writePnorms({
          db,
          model: MODEL,
          column: "pnorm_a",
          geometry: {
            mean: new Float64Array(K),
            precision: new Float64Array(K * K),
            whitener: new Float64Array(K * K),
          },
          onlyMissing: false,
        });

        mode = null;
        await db
          .insert(embeddingMetrics)
          .values({ model: MODEL, version: 0, moments: toBytes(empty) })
          .onConflictDoNothing();
        mode = "insertMetricsFail";
        const rInsOnlyErr = await readMetricState({ db, model: MODEL, emptyMoments: empty });
        mode = null;
        await db.delete(embeddingMetrics).where(eq(embeddingMetrics.model, MODEL));

        mode = "emptyMetricsSelect";
        const rEmptyRow = await readMetricState({ db, model: MODEL, emptyMoments: empty });
        mode = null;

        await insertPostsAndEmbeddingsChunked(db, [
          { id: "pErr", embedding: CLOUD_A[0], model: MODEL },
        ]);
        mode = "batchFail";
        selectCount = 0;
        const cBatchErr = await consumeChanges({ db, model: MODEL, moments: emptyMoments() });
        const cBatchSingleSelect = selectCount === 1;
        const wBatchErr = await writePnorms({
          db,
          model: MODEL,
          column: "pnorm_a",
          geometry: {
            mean: new Float64Array(K),
            precision: new Float64Array(K * K),
            whitener: new Float64Array(K * K),
          },
          onlyMissing: false,
        });
        mode = "execFail";
        const pubErr = await publishMetric({
          db,
          model: MODEL,
          version: 1,
          geometry: {
            mean: new Float64Array(K),
            precision: new Float64Array(K * K),
            whitener: new Float64Array(K * K),
          },
          column: "pnorm_a",
          now: T0,
        });

        // Targeted refreshEmbeddingMetric fault propagation checks
        mode = "metricsFail";
        selectCount = 0;
        const refMetricsOnlyErr = await refreshEmbeddingMetric({
          db,
          now: T0,
          model: MODEL,
          publish: false,
        });
        mode = "changesSelectFail";
        selectCount = 0;
        const refConsumeErr = await refreshEmbeddingMetric({
          db,
          now: T0,
          model: MODEL,
          publish: false,
        });

        mode = null;
        await db
          .update(embeddingMetrics)
          .set({
            version: 1,
            moments: packMomentsBytes(CLOUD_TRANSLATED),
            mean: meanBytesA,
            precision: precBytesA,
            pnormColumn: "pnorm_a",
            switchedAt: T0,
          })
          .where(eq(embeddingMetrics.model, MODEL));
        await db
          .update(postEmbeddings)
          .set({ pnormA: 1.0 })
          .where(eq(postEmbeddings.postId, "pErr"));
        await db.delete(embeddingChanges);

        mode = "fillSelectFail";
        selectCount = 0;
        const refFillErr = await refreshEmbeddingMetric({
          db,
          now: new Date(T0.getTime() + 10_000),
          model: MODEL,
          minCount: N_FULL,
          graceMs: 1000,
          threshold: 0.01,
          publish: true,
        });

        mode = "writtenBatchFail";
        selectCount = 0;
        const refWrittenErr = await refreshEmbeddingMetric({
          db,
          now: new Date(T0.getTime() + 10_000),
          model: MODEL,
          minCount: N_FULL,
          graceMs: 1000,
          threshold: 0.01,
          publish: true,
        });

        mode = "lateSelectFail";
        selectCount = 0;
        postSelCount = 0;
        const refLateErr = await refreshEmbeddingMetric({
          db,
          now: new Date(T0.getTime() + 10_000),
          model: MODEL,
          minCount: N_FULL,
          graceMs: 1000,
          threshold: 0.01,
          publish: true,
        });

        mode = "publishFail";
        selectCount = 0;
        const refPubErr = await refreshEmbeddingMetric({
          db,
          now: new Date(T0.getTime() + 10_000),
          model: MODEL,
          minCount: N_FULL,
          graceMs: 1000,
          threshold: 0.01,
          publish: true,
        });
        mode = null;

        const isBoomMetricErr = (e: unknown) =>
          e instanceof Error &&
          e.name === "EmbeddingMetricError" &&
          (e.cause === boom || (e.cause instanceof Error && e.cause.cause === boom));

        observe("metric", {
          ok:
            loadMissingNull &&
            cBatchSingleSelect &&
            [rBadMod8, rBadLenMoments, rBadMean, lBadMean, rBadPrec, lBadPrec, rEmptyRow].every(
              isMetricErr,
            ) &&
            [
              rInsErr,
              lErr,
              refReadErr,
              rSelErr,
              cSelErr,
              wSelErr,
              rInsOnlyErr,
              cBatchErr,
              wBatchErr,
              pubErr,
              refMetricsOnlyErr,
              refConsumeErr,
              refFillErr,
              refWrittenErr,
              refLateErr,
              refPubErr,
            ].every(isBoomMetricErr),
        });
      } finally {
        client.execute = origExecute;
        client.batch = origBatch;
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_METRIC);
    }
    const obs = trace.find((o) => o.checkpoint === "metric")?.value;
    if (!obs) {
      return violation("metric", "missing metric observation", L_METRIC);
    }
    return differs("metric", L_METRIC, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "readMetricState throws RangeError on corrupt non-multiple-of-4 BLOB",
      law: L_METRIC,
      history: { enumerated: "corruptBlobsAndDbFaults" },
      corrupt: () => [{ checkpoint: "metric", value: { ok: false } }],
    },
  ],
});
