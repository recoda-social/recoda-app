/**
 * This oracle owns similar-post caching, 24-hour TTL enforcement, public-only result
 * hydration, local simulation caching, and semantic text search for Recoda.
 * It owns `src/posts/usecases/similar-posts.ts` and the similar/hydration helpers in
 * `src/posts/repository.ts` (`findVisiblePostsByIds`, `findValidSimilarCache`,
 * `saveSimilarCache`).
 *
 * ```ts
 * getSimilarPosts({ db, embedding, postId, viewerId, includeSameSong, now })
 *   // → PostNotFoundError if postId is invisible to viewerId
 *   // → { posts: [], expired: true, expiresAt } when now >= post.createdAt + 24h
 *   // → cached or fresh top-3 public posts (preserving rank, excluding private even for author)
 * getLocalSimulatedSimilarPosts({ db, postId, viewerId, includeSameSong, simulate, now })
 *   // → caches only when simulated posts resolve to visible public DB posts
 * searchPosts({ db, embedding, text, viewerId })
 *   // → top-20 public posts ordered by similarity without writing to vector store
 * ```
 *
 * Why must `findVisiblePostsByIds` exclude private posts even for their author? Calling
 * `getSimilarPosts` or `getLocalSimulatedSimilarPosts` from cache when a previously public
 * post is later made private must not leak private reflections into similar-post suggestions,
 * matching fresh vector search (`visibility = 'public'`).
 */
import type { InStatement } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import {
  likes,
  postEmbeddings,
  posts,
  postSimilarCacheItems,
  postSimilarCaches,
  songs,
  users,
} from "db";
import {
  EMBEDDING_DIMENSIONS,
  EMBEDDING_INPUT_DIMENSIONS,
  EMBEDDING_MODEL,
  SIMILAR_CACHE_TTL_MS,
} from "db/constants";
import { and, eq } from "drizzle-orm";
import fc from "fast-check";
import { vi } from "vite-plus/test";
import { EmbeddingRequestError } from "../../src/embeddings/errors.ts";
import type { Transform } from "../../src/embeddings/transform.ts";
import type { Embedder, VectorStore } from "../../src/embeddings/vector-store.ts";
import type { Database } from "../../src/lib/db.ts";
import { findValidSimilarCache, saveSimilarCache } from "../../src/posts/repository.ts";
import {
  getLocalSimulatedSimilarPosts,
  getSimilarPosts,
  searchPosts,
} from "../../src/posts/usecases/similar-posts.ts";
import type { PostView } from "../../src/posts/usecases/post-view.ts";
import { createTestDb } from "../helpers/db.ts";
import { memoryStore } from "../helpers/vector-store.ts";

const AUTHORITY =
  "apps/api/src/posts/usecases/similar-posts.ts; apps/api/src/posts/repository.ts; " +
  "apps/api/tests/posts/usecases/similar-posts.test.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: private posts must be excluded from similar-post and search results even when viewed by their own author.";

const SEEDS = [20_261_208];
const T0 = Date.UTC(2026, 10, 1, 0, 0, 0);
const P1 = "P1 origin visibility and 24h TTL";
const P2 = "P2 cache isolation rank and public-only hydration";
const P3 = "P3 local simulation, text search, and errors as values";

type CandInfo = {
  userId: string;
  songIsrc: string;
  visibility: "public" | "private";
  hidden: boolean;
  deleted: boolean;
  sim: number;
  hasEmb: boolean;
};

/** Flat shape of every `step N` observation the cache driver records; absent fields stay undefined. */
type CacheStepObs = {
  kind: string;
  name?: string;
  postIdIncluded?: boolean;
  modelIncluded?: boolean;
  didEmbed?: boolean;
  expired?: boolean;
  expiresAt?: string;
  ids?: Array<string>;
  likedFlags?: Array<boolean>;
  postsSelectCount?: number;
  cacheCreatedAtPositive?: boolean | null;
};

function isCacheStepObs(value: unknown): value is CacheStepObs {
  return (
    typeof value === "object" && value !== null && "kind" in value && typeof value.kind === "string"
  );
}

type BatchStatement = Parameters<Database["$client"]["batch"]>[0][number];

function sqlOf(stmt: InStatement | BatchStatement): string {
  if (typeof stmt === "string") {
    return stmt;
  }
  if (Array.isArray(stmt)) {
    return stmt[0];
  }
  return stmt.sql;
}

// Deterministic identity-prefix transform projecting first k coords from 2048 -> 256 dimensions
const IDENTITY_TRANSFORM: Transform = {
  model: EMBEDDING_MODEL,
  a: (() => {
    const arr = new Float32Array(EMBEDDING_DIMENSIONS * EMBEDDING_INPUT_DIMENSIONS);
    for (let i = 0; i < 8; i++) {
      arr[i * EMBEDDING_INPUT_DIMENSIONS + i] = 1;
    }
    return arr;
  })(),
  b: new Float32Array(EMBEDDING_DIMENSIONS),
};

function makeXVector(cosSim: number, orthoDim: number): Float32Array {
  const v = new Float32Array(EMBEDDING_INPUT_DIMENSIONS);
  v[0] = cosSim;
  v[orthoDim] = Math.sqrt(Math.max(0, 1 - cosSim * cosSim));
  return v;
}

function makeEmbVector(cosSim: number, orthoDim: number): Array<number> {
  const v = Array.from<number>({ length: EMBEDDING_DIMENSIONS }).fill(0);
  v[0] = cosSim;
  v[orthoDim] = Math.sqrt(Math.max(0, 1 - cosSim * cosSim));
  return v;
}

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
      "DELETE FROM likes",
      "DELETE FROM post_embeddings",
      "DELETE FROM posts",
      "DELETE FROM songs",
      "DELETE FROM users",
    ],
    "write",
  );
  return db;
}

async function seedBaseFixture(db: Database) {
  await db.insert(users).values([
    { id: "u1", name: "User 1", email: "u1@example.com", publicId: "pub1" },
    { id: "u2", name: "User 2", email: "u2@example.com", publicId: "pub2" },
    {
      id: "uSusp",
      name: "Suspended",
      email: "susp@example.com",
      publicId: "pubSusp",
      suspendedAt: new Date(T0),
    },
    {
      id: "uDel",
      name: "Deleted",
      email: "del@example.com",
      publicId: "pubDel",
      deletedAt: new Date(T0),
    },
  ]);
  await db.insert(songs).values([
    { isrc: "JPAA00000001", appleSongId: "1", fetchedAt: new Date(T0) },
    { isrc: "JPAA00000002", appleSongId: "2", fetchedAt: new Date(T0) },
  ]);
  // Target posts + candidate pools:
  // Targets: originPub (u1, public, s1), originPriv (u1, private, s1), originHidden, originDeleted, originSusp, originZero (public, s2, orthogonal so 0 hits? Note vector_top_k finds close vectors; we can delete other embeddings when testing empty search hits)
  // Candidates (all public on created):
  //   same1 (u1, s1, sim=0.99)
  //   cand1 (u2, s2, sim=0.95)
  //   cand2 (u1, s2, sim=0.90) -- owned by u1! Used to test making cand2 private!
  //   cand3 (u2, s2, sim=0.80)
  //   cand4 (u2, s2, sim=0.70)
  await db.insert(posts).values([
    {
      id: "originPub",
      userId: "u1",
      songIsrc: "JPAA00000001",
      content: "originPub",
      createdAt: new Date(T0),
    },
    {
      id: "originPriv",
      userId: "u1",
      songIsrc: "JPAA00000001",
      content: "originPriv",
      visibility: "private",
      createdAt: new Date(T0),
    },
    {
      id: "originHidden",
      userId: "u1",
      songIsrc: "JPAA00000001",
      content: "originHidden",
      hiddenAt: new Date(T0),
      createdAt: new Date(T0),
    },
    {
      id: "originDeleted",
      userId: "u1",
      songIsrc: "JPAA00000001",
      content: "originDeleted",
      deletedAt: new Date(T0),
      createdAt: new Date(T0),
    },
    {
      id: "originSusp",
      userId: "uSusp",
      songIsrc: "JPAA00000001",
      content: "originSusp",
      createdAt: new Date(T0),
    },
    {
      id: "same1",
      userId: "u1",
      songIsrc: "JPAA00000001",
      content: "same1",
      createdAt: new Date(T0),
    },
    {
      id: "cand1",
      userId: "u2",
      songIsrc: "JPAA00000002",
      content: "cand1",
      createdAt: new Date(T0),
    },
    {
      id: "cand2",
      userId: "u1",
      songIsrc: "JPAA00000002",
      content: "cand2",
      createdAt: new Date(T0),
    },
    {
      id: "cand3",
      userId: "u2",
      songIsrc: "JPAA00000002",
      content: "cand3",
      createdAt: new Date(T0),
    },
    {
      id: "cand4",
      userId: "u2",
      songIsrc: "JPAA00000002",
      content: "cand4",
      createdAt: new Date(T0),
    },
    {
      id: "candDelAuthor",
      userId: "uDel",
      songIsrc: "JPAA00000002",
      content: "candDelAuthor",
      createdAt: new Date(T0),
    },
  ]);
  await db.insert(postEmbeddings).values([
    { postId: "same1", embedding: makeEmbVector(0.99, 1), norm: 1, model: EMBEDDING_MODEL },
    { postId: "cand1", embedding: makeEmbVector(0.95, 2), norm: 1, model: EMBEDDING_MODEL },
    { postId: "cand2", embedding: makeEmbVector(0.9, 3), norm: 1, model: EMBEDDING_MODEL },
    { postId: "cand3", embedding: makeEmbVector(0.8, 4), norm: 1, model: EMBEDDING_MODEL },
    { postId: "cand4", embedding: makeEmbVector(0.7, 5), norm: 1, model: EMBEDDING_MODEL },
  ]);
  await db.insert(likes).values([{ userId: "u1", postId: "cand1" }]);
}

// =====================================================================
// Property 1: getSimilarPosts Cache, TTL & Visibility
// =====================================================================

type CacheOp =
  | {
      kind: "fetch";
      postId:
        | "originPub"
        | "originPriv"
        | "originHidden"
        | "originDeleted"
        | "originSusp"
        | "missing";
      viewerId: "u1" | "u2";
      includeSameSong: boolean;
      timeOffsetMs: number;
      useNullTransform: boolean;
    }
  | {
      kind: "mutateCand";
      target: "cand1" | "cand2" | "cand3";
      action: "private" | "hide" | "delete" | "suspendAuthor" | "deleteAuthor";
    }
  | {
      kind: "seedCustomCache";
      postId: "originPub" | "originPriv";
      includeSameSong: boolean;
      itemIds: Array<
        | "cand1"
        | "cand2"
        | "cand3"
        | "cand4"
        | "same1"
        | "originHidden"
        | "originDeleted"
        | "originSusp"
        | "candDelAuthor"
      >;
      expired: boolean;
    }
  | { kind: "clearEmbeddings" };

type CacheHist = { ops: Array<CacheOp> };

const timeOffsetArb = fc.constantFrom(
  1000,
  2000,
  3000,
  SIMILAR_CACHE_TTL_MS - 1,
  SIMILAR_CACHE_TTL_MS,
  SIMILAR_CACHE_TTL_MS + 1000,
);

const cacheOpArb: fc.Arbitrary<CacheOp> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc.record({
      kind: fc.constant("fetch" as const),
      postId: fc.constantFrom<
        "originPub" | "originPriv" | "originHidden" | "originDeleted" | "originSusp" | "missing"
      >("originPub", "originPriv", "originHidden", "originDeleted", "originSusp", "missing"),
      viewerId: fc.constantFrom<"u1" | "u2">("u1", "u2"),
      includeSameSong: fc.boolean(),
      timeOffsetMs: timeOffsetArb,
      useNullTransform: fc.boolean(),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("mutateCand" as const),
      target: fc.constantFrom<"cand1" | "cand2" | "cand3">("cand1", "cand2", "cand3"),
      action: fc.constantFrom<"private" | "hide" | "delete" | "suspendAuthor" | "deleteAuthor">(
        "private",
        "hide",
        "delete",
        "suspendAuthor",
        "deleteAuthor",
      ),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("seedCustomCache" as const),
      postId: fc.constantFrom<"originPub" | "originPriv">("originPub", "originPriv"),
      includeSameSong: fc.boolean(),
      itemIds: fc.uniqueArray(
        fc.constantFrom<
          | "cand1"
          | "cand2"
          | "cand3"
          | "cand4"
          | "same1"
          | "originHidden"
          | "originDeleted"
          | "originSusp"
          | "candDelAuthor"
        >(
          "cand1",
          "cand2",
          "cand3",
          "cand4",
          "same1",
          "originHidden",
          "originDeleted",
          "originSusp",
          "candDelAuthor",
        ),
        { minLength: 0, maxLength: 6 },
      ),
      expired: fc.boolean(),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant("clearEmbeddings" as const) }),
  },
);

const p12States = [
  "invisible origin rejected",
  "ttl exact boundary expired",
  "cache hit skips embed",
  "empty cache hit",
  "includeSameSong isolated",
  "post-cache private excluded for author",
  "custom cache expiresAt preserved",
  "expired cache overwritten",
] as const;

oracleProperty({
  id: "similar-posts/cache-and-ttl",
  owns: [
    "src/posts/usecases/similar-posts.ts#getSimilarPosts",
    "src/posts/usecases/similar-posts.ts#toPostViews",
    "src/posts/repository.ts#findVisiblePostsByIds",
    "src/posts/repository.ts#findValidSimilarCache",
    "src/posts/repository.ts#saveSimilarCache",
  ],
  law: {
    statement:
      "getSimilarPosts returns PostNotFoundError for invisible origins, expired: true at or after createdAt + 24h without embedding, caches per includeSameSong (including 0 hits and overwriting expired entries), preserves cached expiresAt and rank order, and filters out non-public/hidden/deleted/inactive-author candidates even for the author.",
    authority: AUTHORITY,
    limits: "Uses deterministic unit-prefix embeddings on active non-null content.",
  },
  histories: {
    arbitrary: fc.record({ ops: fc.array(cacheOpArb, { minLength: 1, maxLength: 8 }) }),
    states: [...p12States],
    runs: 60,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "ttl boundary and invisible origins",
        enters: ["invisible origin rejected", "ttl exact boundary expired"],
        build: (): CacheHist => ({
          ops: [
            {
              kind: "fetch",
              postId: "originPriv",
              viewerId: "u2",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originHidden",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originDeleted",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originSusp",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: SIMILAR_CACHE_TTL_MS,
              useNullTransform: false,
            },
          ],
        }),
      },
      {
        name: "author private post filtered on cache hit and includeSameSong isolated",
        enters: [
          "cache hit skips embed",
          "includeSameSong isolated",
          "post-cache private excluded for author",
        ],
        build: (): CacheHist => ({
          ops: [
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: true,
              timeOffsetMs: 2000,
              useNullTransform: false,
            },
            { kind: "mutateCand", target: "cand2", action: "private" },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 3000,
              useNullTransform: true,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: true,
              timeOffsetMs: 3000,
              useNullTransform: true,
            },
          ],
        }),
      },
      {
        name: "empty cache hit and expired cache overwrite",
        enters: [
          "empty cache hit",
          "expired cache overwritten",
          "custom cache expiresAt preserved",
        ],
        build: (): CacheHist => ({
          ops: [
            {
              kind: "seedCustomCache",
              postId: "originPub",
              includeSameSong: false,
              itemIds: [],
              expired: false,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: true,
            },
            {
              kind: "seedCustomCache",
              postId: "originPriv",
              includeSameSong: true,
              itemIds: ["cand4"],
              expired: false,
            },
            {
              kind: "seedCustomCache",
              postId: "originPub",
              includeSameSong: true,
              itemIds: ["cand3", "cand1"],
              expired: true,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: true,
              timeOffsetMs: 2000,
              useNullTransform: false,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: true,
              timeOffsetMs: 3000,
              useNullTransform: true,
            },
            {
              kind: "fetch",
              postId: "originPriv",
              viewerId: "u1",
              includeSameSong: true,
              timeOffsetMs: 3000,
              useNullTransform: true,
            },
          ],
        }),
      },
      {
        name: "cache hydration excludes hidden, deleted, private, and inactive authors",
        enters: ["post-cache private excluded for author", "custom cache expiresAt preserved"],
        build: (): CacheHist => ({
          ops: [
            { kind: "mutateCand", target: "cand2", action: "private" },
            {
              kind: "seedCustomCache",
              postId: "originPub",
              includeSameSong: false,
              itemIds: [
                "cand1",
                "cand2",
                "originHidden",
                "originDeleted",
                "originSusp",
                "candDelAuthor",
              ],
              expired: false,
            },
            {
              kind: "fetch",
              postId: "originPub",
              viewerId: "u1",
              includeSameSong: false,
              timeOffsetMs: 1000,
              useNullTransform: true,
            },
          ],
        }),
      },
    ],
  },
  reached: (h) => {
    const out = new Set<string>();
    for (let i = 0; i < h.ops.length; i++) {
      const op = h.ops[i];
      if (op.kind === "fetch") {
        if (
          op.postId === "originHidden" ||
          op.postId === "originDeleted" ||
          op.postId === "originSusp" ||
          op.postId === "missing" ||
          (op.postId === "originPriv" && op.viewerId === "u2")
        ) {
          out.add("invisible origin rejected");
        } else if (op.timeOffsetMs >= SIMILAR_CACHE_TTL_MS) {
          out.add("ttl exact boundary expired");
        }
      }
    }
    const seededValid = h.ops.some((o) => o.kind === "seedCustomCache" && !o.expired);
    const seededEmpty = h.ops.some(
      (o) => o.kind === "seedCustomCache" && !o.expired && o.itemIds.length === 0,
    );
    const hasExpiredSeed = h.ops.some((o) => o.kind === "seedCustomCache" && o.expired);
    if (seededValid) {
      out.add("custom cache expiresAt preserved");
      out.add("cache hit skips embed");
    }
    if (seededEmpty) {
      out.add("empty cache hit");
    }
    if (hasExpiredSeed) {
      out.add("expired cache overwritten");
    }
    const fetchesSameFalse = h.ops.filter(
      (o) =>
        o.kind === "fetch" &&
        o.postId === "originPub" &&
        !o.includeSameSong &&
        o.timeOffsetMs < SIMILAR_CACHE_TTL_MS,
    );
    const fetchesSameTrue = h.ops.filter(
      (o) =>
        o.kind === "fetch" &&
        o.postId === "originPub" &&
        o.includeSameSong &&
        o.timeOffsetMs < SIMILAR_CACHE_TTL_MS,
    );
    if (fetchesSameFalse.length >= 2) {
      out.add("cache hit skips embed");
    }
    if (fetchesSameFalse.length >= 1 && fetchesSameTrue.length >= 1) {
      out.add("includeSameSong isolated");
    }
    if (
      h.ops.some(
        (o) => o.kind === "mutateCand" && o.target === "cand2" && o.action === "private",
      ) &&
      h.ops.some((o) => o.kind === "fetch" && o.viewerId === "u1")
    ) {
      out.add("post-cache private excluded for author");
    }
    return [...out];
  },
  model: (h: CacheHist) => {
    const activeUsers = new Set(["u1", "u2"]);
    const candState = new Map<string, CandInfo>(
      Object.entries({
        originPub: {
          userId: "u1",
          songIsrc: "JPAA00000001",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 1.0,
          hasEmb: false,
        },
        originPriv: {
          userId: "u1",
          songIsrc: "JPAA00000001",
          visibility: "private",
          hidden: false,
          deleted: false,
          sim: 0,
          hasEmb: false,
        },
        originHidden: {
          userId: "u1",
          songIsrc: "JPAA00000001",
          visibility: "public",
          hidden: true,
          deleted: false,
          sim: 0,
          hasEmb: false,
        },
        originDeleted: {
          userId: "u1",
          songIsrc: "JPAA00000001",
          visibility: "public",
          hidden: false,
          deleted: true,
          sim: 0,
          hasEmb: false,
        },
        originSusp: {
          userId: "uSusp",
          songIsrc: "JPAA00000001",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0,
          hasEmb: false,
        },
        same1: {
          userId: "u1",
          songIsrc: "JPAA00000001",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0.99,
          hasEmb: true,
        },
        cand1: {
          userId: "u2",
          songIsrc: "JPAA00000002",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0.95,
          hasEmb: true,
        },
        cand2: {
          userId: "u1",
          songIsrc: "JPAA00000002",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0.9,
          hasEmb: true,
        },
        cand3: {
          userId: "u2",
          songIsrc: "JPAA00000002",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0.8,
          hasEmb: true,
        },
        cand4: {
          userId: "u2",
          songIsrc: "JPAA00000002",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0.7,
          hasEmb: true,
        },
        candDelAuthor: {
          userId: "uDel",
          songIsrc: "JPAA00000002",
          visibility: "public",
          hidden: false,
          deleted: false,
          sim: 0,
          hasEmb: false,
        },
      } satisfies Record<string, CandInfo>),
    );
    const caches = new Map<
      string,
      { ids: Array<string>; expiresAtMs: number; createdAtPositive: boolean }
    >();

    const isPubliclyVisible = (id: string) => {
      const c = candState.get(id);
      return Boolean(
        c && c.visibility === "public" && !c.hidden && !c.deleted && activeUsers.has(c.userId),
      );
    };

    const steps = h.ops.map((op) => {
      if (op.kind === "mutateCand") {
        const c = candState.get(op.target);
        if (c && op.action === "private") {
          c.visibility = "private";
        }
        if (c && op.action === "hide") {
          c.hidden = true;
        }
        if (c && op.action === "delete") {
          c.deleted = true;
        }
        if (c && (op.action === "suspendAuthor" || op.action === "deleteAuthor")) {
          activeUsers.delete(c.userId);
        }
        return { kind: "mutate" as const };
      }
      if (op.kind === "clearEmbeddings") {
        for (const c of candState.values()) {
          c.hasEmb = false;
        }
        return { kind: "clear" as const };
      }
      if (op.kind === "seedCustomCache") {
        const key = `${op.postId}|${op.includeSameSong}`;
        const expiresAtMs = op.expired ? T0 + 500 : T0 + SIMILAR_CACHE_TTL_MS - 5000;
        caches.set(key, { ids: [...op.itemIds], expiresAtMs, createdAtPositive: false });
        return { kind: "seed" as const };
      }

      const originVisible =
        activeUsers.has("u1") &&
        (op.postId === "originPub" || (op.postId === "originPriv" && op.viewerId === "u1"));
      if (!originVisible) {
        return { kind: "error" as const, name: "PostNotFoundError", postId: op.postId };
      }
      const ttlExpMs = T0 + SIMILAR_CACHE_TTL_MS;
      const nowMs = T0 + op.timeOffsetMs;
      if (nowMs >= ttlExpMs) {
        return {
          kind: "ok" as const,
          expired: true,
          expiresAt: new Date(ttlExpMs).toISOString(),
          ids: [] as Array<string>,
          likedFlags: [] as Array<boolean>,
          embedded: false,
          emptyIdListHydrate: false,
          cacheCreatedAtPositive:
            caches.get(`${op.postId}|${op.includeSameSong}`)?.createdAtPositive ?? null,
        };
      }
      const cacheKey = `${op.postId}|${op.includeSameSong}`;
      const existing = caches.get(cacheKey);
      if (existing && existing.expiresAtMs > nowMs) {
        const ids = existing.ids.filter((id) => isPubliclyVisible(id));
        const likedFlags = ids.map((id) => op.viewerId === "u1" && id === "cand1");
        return {
          kind: "ok" as const,
          expired: false,
          expiresAt: new Date(existing.expiresAtMs).toISOString(),
          ids,
          likedFlags,
          embedded: false,
          emptyIdListHydrate: existing.ids.length === 0,
          cacheCreatedAtPositive: existing.createdAtPositive,
        };
      }
      if (op.useNullTransform) {
        return { kind: "error" as const, name: "EmbeddingUnavailableError", postId: null };
      }
      if (op.postId === "originPub") {
        const origin = candState.get("originPub");
        if (origin) {
          origin.hasEmb = true;
        }
      }
      const matched = [...candState.entries()]
        .filter(
          ([id, c]) =>
            id !== op.postId &&
            // 似た感想は他人の感想を探すためのものなので、元の投稿者の投稿は返さない
            c.userId !== candState.get(op.postId)?.userId &&
            c.hasEmb &&
            (op.includeSameSong || c.songIsrc !== "JPAA00000001") &&
            isPubliclyVisible(id),
        )
        .sort(([, a], [, b]) => b.sim - a.sim)
        .slice(0, 3)
        .map(([id]) => id);
      caches.set(cacheKey, { ids: matched, expiresAtMs: ttlExpMs, createdAtPositive: true });
      const likedFlags = matched.map((id) => op.viewerId === "u1" && id === "cand1");
      return {
        kind: "ok" as const,
        expired: false,
        expiresAt: new Date(ttlExpMs).toISOString(),
        ids: matched,
        likedFlags,
        embedded: true,
        emptyIdListHydrate: matched.length === 0,
        cacheCreatedAtPositive: true,
      };
    });

    return steps;
  },
  driver: async (h: CacheHist, observe) => {
    try {
      const db = await getCleanDb();
      await seedBaseFixture(db);
      const { store } = memoryStore();
      let embedCalls = 0;
      const embed: Embedder = async (texts) => {
        embedCalls += 1;
        // Distinct cosine angle per call slightly? No: originPub/originPriv both query [0.999, 0.04...] on dim 6,
        // wait: same1 uses dim 1 -> query [1, 0...] with [1, ...] = 1.0 whereas [0.9999, ...] = 0.9999 > same1 (0.99)!
        return texts.map(() => makeXVector(1, 6));
      };

      for (let i = 0; i < h.ops.length; i++) {
        const op = h.ops[i];
        if (op.kind === "mutateCand") {
          const authorId = op.target === "cand2" ? "u1" : "u2";
          if (op.action === "private") {
            await db.update(posts).set({ visibility: "private" }).where(eq(posts.id, op.target));
          } else if (op.action === "hide") {
            await db
              .update(posts)
              .set({ hiddenAt: new Date(T0) })
              .where(eq(posts.id, op.target));
          } else if (op.action === "delete") {
            await db
              .update(posts)
              .set({ deletedAt: new Date(T0) })
              .where(eq(posts.id, op.target));
          } else if (op.action === "suspendAuthor") {
            await db
              .update(users)
              .set({ suspendedAt: new Date(T0) })
              .where(eq(users.id, authorId));
          } else if (op.action === "deleteAuthor") {
            await db
              .update(users)
              .set({ deletedAt: new Date(T0) })
              .where(eq(users.id, authorId));
          }
          observe(`step ${i}`, { kind: "mutate" });
          continue;
        }
        if (op.kind === "clearEmbeddings") {
          await db.delete(postEmbeddings);
          observe(`step ${i}`, { kind: "clear" });
          continue;
        }
        if (op.kind === "seedCustomCache") {
          const sameSongFlag = op.includeSameSong ? 1 : 0;
          const expiresAt = new Date(op.expired ? T0 + 500 : T0 + SIMILAR_CACHE_TTL_MS - 5000);
          await db
            .insert(postSimilarCaches)
            .values({
              postId: op.postId,
              includeSameSong: sameSongFlag,
              expiresAt,
              createdAt: new Date(0),
            })
            .onConflictDoUpdate({
              target: [postSimilarCaches.postId, postSimilarCaches.includeSameSong],
              set: { expiresAt, createdAt: new Date(0) },
            });
          await db
            .delete(postSimilarCacheItems)
            .where(
              and(
                eq(postSimilarCacheItems.postId, op.postId),
                eq(postSimilarCacheItems.includeSameSong, sameSongFlag),
              ),
            );
          if (op.itemIds.length > 0) {
            await db.insert(postSimilarCacheItems).values(
              op.itemIds.map((similarPostId, rank) => ({
                postId: op.postId,
                includeSameSong: sameSongFlag,
                rank,
                similarPostId,
              })),
            );
          }
          observe(`step ${i}`, { kind: "seed" });
          continue;
        }

        const beforeCalls = embedCalls;
        const executeSpy = vi.spyOn(db.$client, "execute");
        let res: Awaited<ReturnType<typeof getSimilarPosts>>;
        let postsSelectCount = 0;
        try {
          res = await getSimilarPosts({
            db,
            embedding: {
              embed,
              store,
              transform: op.useNullTransform ? null : IDENTITY_TRANSFORM,
            },
            postId: op.postId,
            viewerId: op.viewerId,
            includeSameSong: op.includeSameSong,
            now: new Date(T0 + op.timeOffsetMs),
          });
        } finally {
          postsSelectCount = executeSpy.mock.calls.filter(([stmt]) =>
            sqlOf(stmt).toLowerCase().includes('from "posts"'),
          ).length;
          executeSpy.mockRestore();
        }
        const didEmbed = embedCalls > beforeCalls && op.timeOffsetMs < SIMILAR_CACHE_TTL_MS;
        if (res instanceof Error) {
          observe(`step ${i}`, {
            kind: "error",
            name: res.name,
            postIdIncluded: res.message.includes(op.postId),
            modelIncluded: res.message.includes(EMBEDDING_MODEL),
            didEmbed,
          });
        } else {
          const [cacheRow] = await db
            .select({ createdAt: postSimilarCaches.createdAt })
            .from(postSimilarCaches)
            .where(
              and(
                eq(postSimilarCaches.postId, op.postId),
                eq(postSimilarCaches.includeSameSong, op.includeSameSong ? 1 : 0),
              ),
            );
          observe(`step ${i}`, {
            kind: "ok",
            expired: res.expired,
            expiresAt: res.expiresAt,
            ids: res.posts.map((p) => p.id),
            likedFlags: res.posts.map((p) => p.likedByMe),
            didEmbed,
            postsSelectCount,
            cacheCreatedAtPositive: cacheRow ? cacheRow.createdAt.getTime() > 0 : null,
          });
        }
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P1);
    }
    for (let i = 0; i < owed.length; i++) {
      const exp = owed[i];
      const obs = trace.find((o) => o.checkpoint === `step ${i}`)?.value;
      if (!isCacheStepObs(obs)) {
        return violation(`step ${i}`, "missing step observation", P1);
      }
      if (exp.kind === "mutate" || exp.kind === "clear" || exp.kind === "seed") {
        const diff = differs(`step ${i}`, P1, obs, { kind: exp.kind });
        if (diff) {
          return diff;
        }
        continue;
      }
      const op = h.ops[i];
      const law =
        op.kind === "fetch" &&
        (op.timeOffsetMs >= SIMILAR_CACHE_TTL_MS || exp.name === "PostNotFoundError")
          ? P1
          : P2;
      if (exp.kind === "error") {
        const diff = differs(
          `step ${i}`,
          law,
          {
            kind: obs.kind,
            name: obs.name,
            postIdIncluded: exp.postId !== null ? obs.postIdIncluded : true,
            modelIncluded: exp.name === "EmbeddingUnavailableError" ? obs.modelIncluded : true,
            didEmbed: obs.didEmbed,
          },
          {
            kind: "error",
            name: exp.name,
            postIdIncluded: true,
            modelIncluded: true,
            didEmbed: false,
          },
        );
        if (diff) {
          return diff;
        }
      } else {
        const checkEmptyHit = exp.emptyIdListHydrate && !exp.embedded && !exp.expired;
        const diff = differs(
          `step ${i}`,
          law,
          {
            kind: obs.kind,
            expired: obs.expired,
            expiresAt: obs.expiresAt,
            ids: obs.ids,
            likedFlags: obs.likedFlags,
            cacheCreatedAtPositive: obs.cacheCreatedAtPositive,
            ...(exp.embedded === false ? { didEmbed: obs.didEmbed } : undefined),
            ...(checkEmptyHit ? { postsSelectCount: obs.postsSelectCount } : undefined),
          },
          {
            kind: "ok",
            expired: exp.expired,
            expiresAt: exp.expiresAt,
            ids: exp.ids,
            likedFlags: exp.likedFlags,
            cacheCreatedAtPositive: exp.cacheCreatedAtPositive,
            ...(exp.embedded === false ? { didEmbed: false } : undefined),
            ...(checkEmptyHit ? { postsSelectCount: 1 } : undefined),
          },
        );
        if (diff) {
          return diff;
        }
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "findVisiblePostsByIds leaks author private post from cache",
      law: P2,
      history: {
        constructed: "author private post filtered on cache hit and includeSameSong isolated",
      },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 3"
            ? {
                checkpoint: "step 3",
                value: {
                  kind: "ok",
                  expired: false,
                  expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS).toISOString(),
                  ids: ["cand1", "cand2", "cand3"],
                  likedFlags: [true, false, false],
                  didEmbed: false,
                  cacheCreatedAtPositive: true,
                },
              }
            : o,
        ),
    },
    {
      name: "getSimilarPosts ignores 24h TTL expiration",
      law: P1,
      history: { constructed: "ttl boundary and invisible origins" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "step 4"
            ? {
                checkpoint: "step 4",
                value: {
                  kind: "ok",
                  expired: false,
                  expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS).toISOString(),
                  ids: ["cand1"],
                  likedFlags: [true],
                  didEmbed: true,
                  cacheCreatedAtPositive: null,
                },
              }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 2: getLocalSimulatedSimilarPosts & searchPosts
// =====================================================================

type LocalSearchHist =
  | {
      kind: "local";
      originKind: "public" | "hidden";
      expired: boolean;
      preSeedCache: boolean;
      includeSameSong: boolean;
      simMode: "dbWithPrivate" | "fakeOnly";
      useDefaultNow: boolean;
    }
  | {
      kind: "search";
      nullTransform: boolean;
      seedManyCount: number; // 0, 3, 22 (tests >20 limit!)
      includePrivateAndHidden: boolean;
    };

const localSearchArb: fc.Arbitrary<LocalSearchHist> = fc.oneof(
  fc.record({
    kind: fc.constant("local" as const),
    originKind: fc.constantFrom<"public" | "hidden">("public", "hidden"),
    expired: fc.boolean(),
    preSeedCache: fc.boolean(),
    includeSameSong: fc.boolean(),
    simMode: fc.constantFrom<"dbWithPrivate" | "fakeOnly">("dbWithPrivate", "fakeOnly"),
    useDefaultNow: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("search" as const),
    nullTransform: fc.boolean(),
    seedManyCount: fc.constantFrom(0, 3, 22),
    includePrivateAndHidden: fc.boolean(),
  }),
);

function makeFakePostView(id: string): PostView {
  return {
    id,
    content: "fake content",
    visibility: "public",
    likeCount: 0,
    createdAt: new Date(T0),
    author: { publicId: "pubFake", name: "Fake", image: null },
    song: null,
    likedByMe: false,
  };
}

const p3LsStates = [
  "local db simulates and filters private",
  "local fake skips cache save",
  "local cache hit and expired",
  "search limit 20 and filters private",
  "search empty and null transform",
] as const;

oracleProperty({
  id: "similar-posts/local-and-search",
  owns: [
    "src/posts/usecases/similar-posts.ts#getLocalSimulatedSimilarPosts",
    "src/posts/usecases/similar-posts.ts#searchPosts",
  ],
  law: {
    statement:
      "getLocalSimulatedSimilarPosts enforces visibility and 24h TTL, hydrates cached hits, and saves cache only when simulated IDs match visible public DB posts; searchPosts returns at most 20 matching public posts (excluding private/hidden) ordered by similarity without storing query vectors.",
    authority: AUTHORITY,
    limits:
      "Simulated non-DB items are returned uncached only when zero simulated IDs exist as visible DB posts.",
  },
  histories: {
    arbitrary: localSearchArb,
    states: [...p3LsStates],
    runs: 50,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "local db simulated filters author private",
        enters: ["local db simulates and filters private"],
        build: (): LocalSearchHist => ({
          kind: "local",
          originKind: "public",
          expired: false,
          preSeedCache: false,
          includeSameSong: true,
          simMode: "dbWithPrivate",
          useDefaultNow: false,
        }),
      },
      {
        name: "local fake uncached",
        enters: ["local fake skips cache save"],
        build: (): LocalSearchHist => ({
          kind: "local",
          originKind: "public",
          expired: false,
          preSeedCache: false,
          includeSameSong: false,
          simMode: "fakeOnly",
          useDefaultNow: false,
        }),
      },
      {
        name: "local cache hit and expired",
        enters: ["local cache hit and expired"],
        build: (): LocalSearchHist => ({
          kind: "local",
          originKind: "public",
          expired: false,
          preSeedCache: true,
          includeSameSong: true,
          simMode: "fakeOnly",
          useDefaultNow: false,
        }),
      },
      {
        name: "search 22 posts caps at 20 and excludes private",
        enters: ["search limit 20 and filters private"],
        build: (): LocalSearchHist => ({
          kind: "search",
          nullTransform: false,
          seedManyCount: 22,
          includePrivateAndHidden: true,
        }),
      },
      {
        name: "search null transform and empty",
        enters: ["search empty and null transform"],
        build: (): LocalSearchHist => ({
          kind: "search",
          nullTransform: true,
          seedManyCount: 0,
          includePrivateAndHidden: false,
        }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "local") {
      if (
        h.originKind === "public" &&
        !h.expired &&
        !h.preSeedCache &&
        h.simMode === "dbWithPrivate" &&
        !h.useDefaultNow
      ) {
        out.push("local db simulates and filters private");
      }
      if (h.originKind === "public" && !h.expired && !h.preSeedCache && h.simMode === "fakeOnly") {
        out.push("local fake skips cache save");
      }
      if (h.originKind === "public" && (h.expired || h.preSeedCache) && !h.useDefaultNow) {
        out.push("local cache hit and expired");
      }
    } else {
      if (!h.nullTransform && h.seedManyCount === 22 && h.includePrivateAndHidden) {
        out.push("search limit 20 and filters private");
      }
      if (h.nullTransform || h.seedManyCount === 0) {
        out.push("search empty and null transform");
      }
    }
    return out;
  },
  model: (h: LocalSearchHist) => {
    if (h.kind === "local") {
      if (h.originKind === "hidden") {
        return {
          kind: "error",
          name: "PostNotFoundError",
          postIdIncluded: true,
          loggedError: false,
        };
      }
      if (!h.useDefaultNow && h.expired) {
        return {
          kind: "ok",
          expired: true,
          expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS).toISOString(),
          ids: [],
          cacheSaved: false,
          savedSameSongMatches: false,
          simCalled: false,
          loggedError: false,
        };
      }
      if (h.preSeedCache) {
        return {
          kind: "ok",
          expired: false,
          expiresAt: h.useDefaultNow
            ? "valid-iso"
            : new Date(T0 + SIMILAR_CACHE_TTL_MS - 1000).toISOString(),
          ids: ["cand1"],
          cacheSaved: false,
          savedSameSongMatches: false,
          simCalled: false,
          loggedError: false,
        };
      }
      const freshExpiresAt = h.useDefaultNow
        ? "valid-iso"
        : new Date(T0 + SIMILAR_CACHE_TTL_MS).toISOString();
      if (h.simMode === "dbWithPrivate") {
        // simulated ["cand2"(private to u1!), "cand1"(public)] -> filters out cand2 -> caches ["cand1"]
        return {
          kind: "ok",
          expired: false,
          expiresAt: freshExpiresAt,
          ids: ["cand1"],
          cacheSaved: true,
          savedSameSongMatches: true,
          simCalled: true,
          loggedError: false,
        };
      }
      return {
        kind: "ok",
        expired: false,
        expiresAt: freshExpiresAt,
        ids: ["fake-1", "fake-2"],
        cacheSaved: false,
        savedSameSongMatches: false,
        simCalled: true,
        loggedError: false,
      };
    }
    if (h.nullTransform) {
      return {
        kind: "error",
        name: "EmbeddingUnavailableError",
        modelIncluded: true,
        embedTextMatched: false,
      };
    }
    return {
      kind: "search",
      count: Math.min(20, h.seedManyCount),
      excludesPrivateAndHidden: true,
      storePutCalls: 0,
      embedTextMatched: true,
    };
  },
  driver: async (h: LocalSearchHist, observe) => {
    try {
      const db = await getCleanDb();
      await seedBaseFixture(db);
      const { store } = memoryStore();
      let storePutCalls = 0;
      const wrappedStore: VectorStore = {
        put: async (rows) => {
          storePutCalls += 1;
          return store.put(rows);
        },
        get: (ids) => store.get(ids),
      };

      if (h.kind === "local") {
        const postId = h.originKind === "hidden" ? "originHidden" : "originPub";
        if (h.simMode === "dbWithPrivate") {
          await db.update(posts).set({ visibility: "private" }).where(eq(posts.id, "cand2"));
        }
        if (h.useDefaultNow) {
          await db.update(posts).set({ createdAt: new Date() }).where(eq(posts.id, "originPub"));
        }
        const sameSongFlag = h.includeSameSong ? 1 : 0;
        const decoyFlag = sameSongFlag === 1 ? 0 : 1;
        if (h.preSeedCache) {
          const seededExp = new Date(
            h.useDefaultNow ? Date.now() + 60_000 : T0 + SIMILAR_CACHE_TTL_MS - 1000,
          );
          await db.insert(postSimilarCaches).values([
            { postId: "originPub", includeSameSong: sameSongFlag, expiresAt: seededExp },
            { postId: "originPub", includeSameSong: decoyFlag, expiresAt: seededExp },
          ]);
          await db.insert(postSimilarCacheItems).values([
            { postId: "originPub", includeSameSong: sameSongFlag, rank: 0, similarPostId: "cand1" },
            { postId: "originPub", includeSameSong: decoyFlag, rank: 0, similarPostId: "cand3" },
          ]);
        }
        let loggedCount = 0;
        const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {
          loggedCount += 1;
        });
        let simCalled = false;
        let res: Awaited<ReturnType<typeof getLocalSimulatedSimilarPosts>>;
        try {
          res = await getLocalSimulatedSimilarPosts({
            db,
            postId,
            viewerId: "u1",
            includeSameSong: h.includeSameSong,
            simulate: async () => {
              simCalled = true;
              return h.simMode === "dbWithPrivate"
                ? [makeFakePostView("cand2"), makeFakePostView("cand1")]
                : [makeFakePostView("fake-1"), makeFakePostView("fake-2")];
            },
            ...(h.useDefaultNow
              ? undefined
              : { now: new Date(T0 + (h.expired ? SIMILAR_CACHE_TTL_MS : 1000)) }),
          });
        } finally {
          consoleErrorSpy.mockRestore();
        }
        if (res instanceof Error) {
          observe("local", {
            kind: "error",
            name: res.name,
            postIdIncluded: res.message.includes(postId),
            loggedError: loggedCount > 0,
          });
        } else {
          const caches = await db
            .select()
            .from(postSimilarCaches)
            .where(eq(postSimilarCaches.postId, "originPub"));
          const savedRows = h.preSeedCache ? [] : caches;
          observe("local", {
            kind: "ok",
            expired: res.expired,
            expiresAt: h.useDefaultNow
              ? typeof res.expiresAt === "string" && !Number.isNaN(Date.parse(res.expiresAt))
                ? "valid-iso"
                : "invalid"
              : res.expiresAt,
            ids: res.posts.map((p) => p.id),
            cacheSaved: savedRows.length > 0,
            savedSameSongMatches: savedRows.some((r) => r.includeSameSong === sameSongFlag),
            simCalled,
            loggedError: loggedCount > 0,
          });
        }
        return;
      }

      // searchPosts branch: clear seeded embeddings, insert exact requested count + optional private/hidden
      await db.delete(postEmbeddings);
      if (h.seedManyCount > 0) {
        const bulkPosts = Array.from({ length: h.seedManyCount }, (_, k) => ({
          id: `bulk_${k}`,
          userId: "u2",
          songIsrc: "JPAA00000002",
          content: `bulk ${k}`,
          createdAt: new Date(T0),
        }));
        await db.insert(posts).values(bulkPosts);
        await db.insert(postEmbeddings).values(
          bulkPosts.map((p, k) => ({
            postId: p.id,
            embedding: makeEmbVector(0.99 - k * 0.01, (k % 200) + 10),
            norm: 1,
            model: EMBEDDING_MODEL,
          })),
        );
      }
      if (h.includePrivateAndHidden) {
        await db.insert(posts).values([
          {
            id: "privSearch",
            userId: "u1",
            content: "priv",
            visibility: "private",
            createdAt: new Date(T0),
          },
          {
            id: "hidSearch",
            userId: "u1",
            content: "hid",
            hiddenAt: new Date(T0),
            createdAt: new Date(T0),
          },
        ]);
        await db.insert(postEmbeddings).values([
          {
            postId: "privSearch",
            embedding: makeEmbVector(1, 220),
            norm: 1,
            model: EMBEDDING_MODEL,
          },
          {
            postId: "hidSearch",
            embedding: makeEmbVector(1, 221),
            norm: 1,
            model: EMBEDDING_MODEL,
          },
        ]);
      }

      const receivedTexts: Array<string> = [];
      const res = await searchPosts({
        db,
        embedding: {
          embed: async (texts) => {
            receivedTexts.push(...texts);
            return texts.map(() => makeXVector(1, 1));
          },
          store: wrappedStore,
          transform: h.nullTransform ? null : IDENTITY_TRANSFORM,
        },
        text: "hello",
        viewerId: "u1",
      });
      if (res instanceof Error) {
        observe("search", {
          kind: "error",
          name: res.name,
          modelIncluded: res.message.includes(EMBEDDING_MODEL),
          embedTextMatched: false,
        });
      } else {
        const ids = res.map((p) => p.id);
        observe("search", {
          kind: "search",
          count: ids.length,
          excludesPrivateAndHidden: !ids.includes("privSearch") && !ids.includes("hidSearch"),
          storePutCalls,
          embedTextMatched: receivedTexts.length === 1 && receivedTexts[0] === "hello",
        });
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P3);
    }
    const cp = h.kind === "local" ? "local" : "search";
    const obs = trace.find((o) => o.checkpoint === cp)?.value;
    if (!obs) {
      return violation(cp, `missing ${cp} observation`, P3);
    }
    return differs(cp, P3, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "getLocalSimulatedSimilarPosts leaks private DB post to author",
      law: P3,
      history: { constructed: "local db simulated filters author private" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "local"
            ? {
                checkpoint: "local",
                value: {
                  kind: "ok",
                  expired: false,
                  expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS).toISOString(),
                  ids: ["cand2", "cand1"],
                  cacheSaved: true,
                  savedSameSongMatches: true,
                  simCalled: true,
                  loggedError: false,
                },
              }
            : o,
        ),
    },
  ],
});

// =====================================================================
// Property 3: Errors as Values (All Fault Boundaries)
// =====================================================================

type FaultMode =
  | "similarFindPostFail"
  | "similarCacheReadFail"
  | "similarEmbedFail"
  | "similarCacheSaveFail"
  | "similarHydrateHitFail"
  | "similarHydrateMissFail"
  | "similarCorruptRow"
  | "localFindPostFail"
  | "localCacheReadFail"
  | "localHydrateHitFail"
  | "localHydrateSimFail"
  | "localCacheSaveFail"
  | "searchEmbedFail"
  | "searchHydrateFail"
  | "searchCorruptRow"
  | "directSaveCacheFail"
  | "cacheMissReturnsExactNull";

const FAULT_MODES: ReadonlyArray<FaultMode> = [
  "similarFindPostFail",
  "similarCacheReadFail",
  "similarEmbedFail",
  "similarCacheSaveFail",
  "similarHydrateHitFail",
  "similarHydrateMissFail",
  "similarCorruptRow",
  "localFindPostFail",
  "localCacheReadFail",
  "localHydrateHitFail",
  "localHydrateSimFail",
  "localCacheSaveFail",
  "searchEmbedFail",
  "searchHydrateFail",
  "searchCorruptRow",
  "directSaveCacheFail",
  "cacheMissReturnsExactNull",
];

oracleProperty({
  id: "similar-posts/errors-as-values",
  owns: [
    "src/posts/usecases/similar-posts.ts#getSimilarPosts",
    "src/posts/usecases/similar-posts.ts#getLocalSimulatedSimilarPosts",
    "src/posts/usecases/similar-posts.ts#searchPosts",
    "src/posts/usecases/similar-posts.ts#toPostViews",
    "src/posts/repository.ts#findVisiblePostsByIds",
    "src/posts/repository.ts#findValidSimilarCache",
    "src/posts/repository.ts#saveSimilarCache",
  ],
  law: {
    statement:
      "All similar-post and search use cases return domain Errors as values without throwing (propagating EmbeddingRequestError, returning PostQueryError on DB failures with preserved cause and PostOutputError on malformed rows), findValidSimilarCache returns exact null on miss, and saveSimilarCache failures inside use cases log and continue returning visible posts.",
    authority: AUTHORITY,
    limits: "Enumerates every async boundary fault explicitly.",
  },
  histories: {
    enumerated: FAULT_MODES.map((mode) => ({ mode })),
    states: [...FAULT_MODES],
  },
  label: (h) => h.mode,
  reached: (h) => [h.mode],
  model: (h: { mode: FaultMode }) => {
    switch (h.mode) {
      case "similarCacheSaveFail":
      case "localCacheSaveFail":
        return {
          isError: false,
          name: null,
          causeIsBoom: null,
          exactNull: false,
          loggedError: true,
          postsLen: 1,
        };
      case "cacheMissReturnsExactNull":
        return {
          isError: false,
          name: null,
          causeIsBoom: null,
          exactNull: true,
          loggedError: false,
          postsLen: null,
        };
      case "similarEmbedFail":
      case "searchEmbedFail":
        return {
          isError: true,
          name: "EmbeddingRequestError",
          causeIsBoom: false,
          exactNull: false,
          loggedError: false,
          postsLen: null,
        };
      case "similarCorruptRow":
      case "searchCorruptRow":
        return {
          isError: true,
          name: "PostOutputError",
          causeIsBoom: false,
          exactNull: false,
          loggedError: false,
          postsLen: null,
        };
      default:
        return {
          isError: true,
          name: "PostQueryError",
          causeIsBoom: true,
          exactNull: false,
          loggedError: false,
          postsLen: null,
        };
    }
  },
  driver: async (h: { mode: FaultMode }, observe) => {
    try {
      const db = await getCleanDb();
      await seedBaseFixture(db);
      const { store } = memoryStore();
      let loggedCount = 0;
      const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {
        loggedCount += 1;
      });

      const client = db.$client;
      const origExecute = client.execute.bind(client);
      const origBatch = client.batch.bind(client);
      const boom = new Error("injected db fault");

      let selectPostsCount = 0;
      const executeSpy = vi.spyOn(client, "execute").mockImplementation(async (stmt, args) => {
        const s = sqlOf(stmt);
        const failFindPost =
          (h.mode === "similarFindPostFail" || h.mode === "localFindPostFail") &&
          s.includes('from "posts"');
        const isHydrateSelect = s.includes('from "posts"') && s.includes(" in (");
        const failHydrate =
          (h.mode === "similarHydrateHitFail" ||
            h.mode === "similarHydrateMissFail" ||
            h.mode === "localHydrateHitFail" ||
            h.mode === "localHydrateSimFail" ||
            h.mode === "searchHydrateFail") &&
          (isHydrateSelect ||
            (s.includes('from "posts"') && ++selectPostsCount > 1 && !s.includes("vector_top_k")));
        if (failFindPost || failHydrate) {
          throw boom;
        }
        return origExecute(stmt, args);
      });

      const batchSpy = vi.spyOn(client, "batch").mockImplementation(async (stmts, mode) => {
        const joined = stmts.map(sqlOf).join("\n");
        const failCacheRead =
          (h.mode === "similarCacheReadFail" || h.mode === "localCacheReadFail") &&
          joined.includes("post_similar_caches") &&
          joined.includes("select");
        const failCacheSave =
          (h.mode === "similarCacheSaveFail" ||
            h.mode === "localCacheSaveFail" ||
            h.mode === "directSaveCacheFail") &&
          joined.includes('insert into "post_similar_caches"');
        if (failCacheRead || failCacheSave) {
          throw boom;
        }
        return origBatch(stmts, mode);
      });

      try {
        if (h.mode === "similarHydrateHitFail" || h.mode === "localHydrateHitFail") {
          await db.insert(postSimilarCaches).values({
            postId: "originPub",
            includeSameSong: 0,
            expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS - 1000),
          });
          await db.insert(postSimilarCacheItems).values({
            postId: "originPub",
            includeSameSong: 0,
            rank: 0,
            similarPostId: "cand1",
          });
        }
        if (h.mode === "similarCorruptRow" || h.mode === "searchCorruptRow") {
          await origExecute({
            sql: "UPDATE posts SET created_at = ? WHERE id = ?",
            args: [8_640_000_000_000_001, "cand1"],
          });
        }

        const embed: Embedder = async (texts) => {
          if (h.mode === "similarEmbedFail" || h.mode === "searchEmbedFail") {
            return new EmbeddingRequestError({ cause: new Error("ai fail") });
          }
          return texts.map(() => makeXVector(1, 1));
        };

        let res:
          | Awaited<ReturnType<typeof findValidSimilarCache>>
          | Awaited<ReturnType<typeof saveSimilarCache>>
          | Awaited<ReturnType<typeof getSimilarPosts>>
          | Awaited<ReturnType<typeof searchPosts>>;
        if (h.mode === "cacheMissReturnsExactNull") {
          res = await findValidSimilarCache({
            db,
            postId: "originPub",
            includeSameSong: false,
            now: new Date(T0 + 1000),
          });
        } else if (h.mode === "directSaveCacheFail") {
          res = await saveSimilarCache({
            db,
            postId: "originPub",
            includeSameSong: false,
            similarPostIds: ["cand1"],
            expiresAt: new Date(T0 + SIMILAR_CACHE_TTL_MS),
          });
        } else if (h.mode.startsWith("similar")) {
          if (
            h.mode === "similarCacheSaveFail" ||
            h.mode === "similarHydrateMissFail" ||
            h.mode === "similarCorruptRow"
          ) {
            // Restrict candidates to cand1 alone for deterministic 1-post result / corrupt trigger
            await origExecute("DELETE FROM post_embeddings WHERE post_id <> 'cand1'");
          }
          res = await getSimilarPosts({
            db,
            embedding: { embed, store, transform: IDENTITY_TRANSFORM },
            postId: "originPub",
            viewerId: "u1",
            includeSameSong: false,
            now: new Date(T0 + 1000),
          });
        } else if (h.mode.startsWith("local")) {
          res = await getLocalSimulatedSimilarPosts({
            db,
            postId: "originPub",
            viewerId: "u1",
            includeSameSong: false,
            simulate: async () => [makeFakePostView("cand1")],
            now: new Date(T0 + 1000),
          });
        } else {
          if (h.mode === "searchCorruptRow") {
            await origExecute("DELETE FROM post_embeddings WHERE post_id <> 'cand1'");
          }
          res = await searchPosts({
            db,
            embedding: { embed, store, transform: IDENTITY_TRANSFORM },
            text: "hello",
            viewerId: "u1",
          });
        }

        if (res instanceof Error) {
          observe("result", {
            isError: true,
            name: res.name,
            causeIsBoom:
              res.cause === boom || (res.cause instanceof Error && res.cause.cause === boom),
            exactNull: false,
            loggedError: loggedCount > 0,
            postsLen: null,
          });
        } else if (res === null || res === undefined) {
          observe("result", {
            isError: false,
            name: null,
            causeIsBoom: null,
            exactNull: res === null,
            loggedError: loggedCount > 0,
            postsLen: null,
          });
        } else if (Array.isArray(res)) {
          observe("result", {
            isError: false,
            name: null,
            causeIsBoom: null,
            exactNull: false,
            loggedError: loggedCount > 0,
            postsLen: res.length,
          });
        } else {
          observe("result", {
            isError: false,
            name: null,
            causeIsBoom: null,
            exactNull: false,
            loggedError: loggedCount > 0,
            postsLen: "posts" in res ? res.posts.length : null,
          });
        }
      } finally {
        consoleErrorSpy.mockRestore();
        executeSpy.mockRestore();
        batchSpy.mockRestore();
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P3);
    }
    const obs = trace.find((o) => o.checkpoint === "result")?.value;
    if (!obs) {
      return violation("result", "missing result observation", P3);
    }
    return differs("result", P3, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "saveSimilarCache failure aborts getSimilarPosts instead of logging",
      law: P3,
      history: { enumerated: "similarCacheSaveFail" },
      corrupt: () => [
        {
          checkpoint: "result",
          value: {
            isError: true,
            name: "PostQueryError",
            causeIsBoom: true,
            exactNull: false,
            loggedError: false,
            postsLen: null,
          },
        },
      ],
    },
  ],
});
