import { postEmbeddings } from "db";
import { EMBEDDING_INPUT_DIMENSIONS } from "db/constants";
import { ne } from "drizzle-orm";
import type { Database } from "../../lib/db.ts";
import { EmbeddingRequestError, EmbeddingSaveError } from "../errors.ts";
import { project } from "../transform.ts";
import type { Transform } from "../transform.ts";
import type { Embedder, VectorStore } from "../vector-store.ts";

/** Embedder が返したベクトル列の件数と各ベクトルの次元数を検証する。 */
export function validateEmbeddedVectors(xs: Array<Float32Array>, expectedCount: number) {
  if (xs.length !== expectedCount || xs.some((x) => x.length !== EMBEDDING_INPUT_DIMENSIONS)) {
    return new EmbeddingRequestError({
      cause: new Error("埋め込みの件数または次元数が合わない"),
    });
  }
  return xs;
}

/**
 * x から z を作って post_embeddings に入れる。既に行がある投稿はそのままにする。入れた件数を返す。
 * post_embeddings のトリガーが統計の差分ログを書く（packages/db の embedding_changes）。
 */
export async function saveProjected({
  db,
  transform,
  rows,
}: {
  db: Database;
  transform: Transform;
  rows: Array<{ postId: string; x: Float32Array }>;
}) {
  const firstRow = rows[0];
  if (!firstRow) {
    return 0;
  }
  const [first, ...rest] = rows.map(({ postId, x }) => {
    const { z, norm } = project(transform, x);
    return db
      .insert(postEmbeddings)
      .values({ postId, embedding: z, norm, model: transform.model })
      .onConflictDoUpdate({
        target: postEmbeddings.postId,
        set: {
          embedding: z,
          norm,
          model: transform.model,
          pnormA: null,
          pnormB: null,
        },
        setWhere: ne(postEmbeddings.model, transform.model),
      });
  });
  const saved = await db
    .batch([first, ...rest])
    .catch((error: unknown) => new EmbeddingSaveError({ postId: firstRow.postId, cause: error }));
  if (saved instanceof Error) {
    return saved;
  }
  return saved.reduce((sum, result) => sum + result.rowsAffected, 0);
}

/**
 * 投稿の本文から x を作り、D1 に入れる。変換があれば z も作って Turso に入れる。
 * 変換がまだ無い（transform が null）ときは x だけを入れ、z は変換を作った後にバッチが作る。
 */
export async function embedPosts({
  db,
  embed,
  store,
  transform,
  posts,
}: {
  db: Database;
  embed: Embedder;
  store: VectorStore;
  transform: Transform | null;
  posts: Array<{ id: string; content: string }>;
}) {
  if (posts.length === 0) {
    return { stored: 0, projected: 0 };
  }
  const xs = await embed(posts.map((post) => post.content));
  if (xs instanceof Error) {
    return xs;
  }
  const validated = validateEmbeddedVectors(xs, posts.length);
  if (validated instanceof Error) {
    return validated;
  }

  const rows = posts.map((post, i) => ({ postId: post.id, x: validated[i] }));
  const stored = await store.put(rows);
  if (stored instanceof Error) {
    return stored;
  }

  if (!transform) {
    return { stored: rows.length, projected: 0 };
  }
  const projected = await saveProjected({ db, transform, rows });
  if (projected instanceof Error) {
    return projected;
  }
  return { stored: rows.length, projected };
}
