import { EMBEDDING_MODEL } from "db/constants";
import type { Database } from "../lib/db.ts";
import { logError } from "../lib/log.ts";
import { EmbeddingRequestError, VectorStoreError } from "./errors.ts";
import { loadTransform } from "./transform.ts";
import type { Transform } from "./transform.ts";
import { embedPosts } from "./usecases/embed-posts.ts";
import { EMBEDDING_SOURCE, VECTOR_STORE_SCHEMA } from "./vector-store.ts";
import type { Embedder, VectorStore } from "./vector-store.ts";
import { decodeHalf, encodeHalf } from "./vectors.ts";

export type RunEmbeddingAiFn = (
  model: typeof EMBEDDING_SOURCE,
  payload: { text: Array<string> },
) => Promise<object | null>;

export type XStoreStatement<Self> = {
  bind: (...values: Array<unknown>) => Self;
  run: () => Promise<object>;
  all: <Row>() => Promise<{ results: Array<Row> }>;
};

export type XStoreDatabase<Stmt> = {
  prepare: (query: string) => Stmt;
  batch: (statements: Array<Stmt>) => Promise<Array<object>>;
};

/** Cloudflare D1 のバインド変数上限（100 個）を下回る安全幅で分割して取得する。 */
const X_STORE_GET_CHUNK_SIZE = 90;

/** 埋め込み生成（Workers AI）・元ベクトル保存（D1）・変換読み込みのランタイムを生成する。 */
export function createEmbeddingRuntime<Stmt extends XStoreStatement<Stmt>>({
  db,
  runAi,
  xStore,
}: {
  db: Database;
  runAi: RunEmbeddingAiFn;
  xStore: XStoreDatabase<Stmt>;
}) {
  const embed: Embedder = async (texts) => {
    if (texts.length === 0) {
      return [];
    }
    const outcome = await runAi(EMBEDDING_SOURCE, { text: texts }).then(
      (value) => ({ value }),
      (error: unknown) => new EmbeddingRequestError({ cause: error }),
    );
    if (outcome instanceof Error) {
      return outcome;
    }
    const { value: result } = outcome;
    if (
      typeof result !== "object" ||
      result === null ||
      !("data" in result) ||
      !Array.isArray(result.data) ||
      result.data.length !== texts.length
    ) {
      return new EmbeddingRequestError({ cause: new Error("応答に data が無い") });
    }
    return result.data.map((vector: Iterable<number>) => Float32Array.from(vector));
  };

  // 表を作る文は、ランタイム（isolate）ごとに 1 回だけ実行する。
  let schemaReady: Promise<VectorStoreError | null> | null = null;
  const ensureSchema = () => {
    schemaReady ??= xStore
      .prepare(VECTOR_STORE_SCHEMA)
      .run()
      .then(
        () => null,
        (error: unknown) => {
          schemaReady = null;
          return new VectorStoreError({ cause: error });
        },
      );
    return schemaReady;
  };

  const store: VectorStore = {
    async put(rows) {
      if (rows.length === 0) {
        return null;
      }
      const ready = await ensureSchema();
      if (ready instanceof Error) {
        return ready;
      }
      const now = Date.now();
      const statement = xStore.prepare(
        "INSERT OR IGNORE INTO x_vectors (post_id, source, embedding, created_at) VALUES (?, ?, ?, ?)",
      );
      return xStore
        .batch(
          rows.map((row) => statement.bind(row.postId, EMBEDDING_SOURCE, encodeHalf(row.x), now)),
        )
        .then(
          () => null,
          (error: unknown) => new VectorStoreError({ cause: error }),
        );
    },
    async get(postIds) {
      if (postIds.length === 0) {
        return new Map();
      }
      const ready = await ensureSchema();
      if (ready instanceof Error) {
        return ready;
      }
      const out = new Map<string, Float32Array>();
      for (let i = 0; i < postIds.length; i += X_STORE_GET_CHUNK_SIZE) {
        const chunk = postIds.slice(i, i + X_STORE_GET_CHUNK_SIZE);
        const result = await xStore
          .prepare(
            `SELECT post_id, embedding FROM x_vectors WHERE post_id IN (${chunk.map(() => "?").join(", ")})`,
          )
          .bind(...chunk)
          .all<{ post_id: string; embedding: ArrayBuffer }>()
          .catch((error: unknown) => new VectorStoreError({ cause: error }));
        if (result instanceof Error) {
          return result;
        }
        for (const row of result.results) {
          out.set(row.post_id, decodeHalf(new Uint8Array(row.embedding)));
        }
      }
      return out;
    },
  };

  // 変換は約 2MB あるので、ランタイム（isolate）ごとに 1 回だけ読む。まだ無い（null）ときは、次の投稿で読み直す。
  let transform: Transform | null = null;
  const currentTransform = async () => {
    if (transform) {
      return transform;
    }
    const loaded = await loadTransform({ db, model: EMBEDDING_MODEL });
    if (loaded instanceof Error) {
      return loaded;
    }
    transform = loaded;
    return transform;
  };

  const loadEmbedding = async () => {
    const loaded = await currentTransform();
    if (loaded instanceof Error) {
      return loaded;
    }
    return { embed, store, transform: loaded };
  };

  /**
   * 投稿した直後に、その投稿の埋め込みを作る。応答を返した後に動かす（ctx.waitUntil）。
   * 失敗はログに残すだけにする。作れなかった投稿は、埋め込みのバッチが後で補う。
   */
  const embedNewPost = async (post: { id: string; content: string }) => {
    const loaded = await currentTransform();
    if (loaded instanceof Error) {
      logError(loaded);
    }
    const result = await embedPosts({
      db,
      embed,
      store,
      transform: loaded instanceof Error ? null : loaded,
      posts: [post],
    });
    if (result instanceof Error) {
      logError(result);
    }
  };

  return { embed, store, currentTransform, loadEmbedding, embedNewPost };
}

export type EmbeddingRuntime = ReturnType<typeof createEmbeddingRuntime>;
