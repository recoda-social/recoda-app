import { zValidator } from "@hono/zod-validator";
import { matchErrorPartial } from "errore";
import { Hono } from "hono";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import { fetchSong } from "../lib/apple-music/client.ts";
import { db } from "../lib/db.ts";
import { rateLimit } from "../lib/rate-limit/middleware.ts";
import { PostNotFoundError } from "./errors.ts";
import {
  createPostInput,
  searchPostsQuery,
  similarPostsQuery,
  updatePostInput,
} from "./schemas.ts";
import { createPost } from "./usecases/create-post.ts";
import { EmbeddingUnavailableError } from "../embeddings/errors.ts";
import { currentTransform, embed, embedNewPost, store } from "../embeddings/worker.ts";
import { deletePost } from "./usecases/delete-post.ts";
import { getPost } from "./usecases/get-post.ts";
import { setLike } from "./usecases/like-post.ts";
import { setPostVisibility } from "./usecases/update-post-visibility.ts";
import {
  getLocalSimulatedSimilarPosts,
  getSimilarPosts,
  searchPosts,
} from "./usecases/similar-posts.ts";
import { logError } from "../lib/log.ts";
import { isLocalSimilarSimulationEnabled, simulateLocalSimilarPosts } from "./local-similar.ts";

const INTERNAL_ERROR = "処理に失敗しました。時間をおいて、もう一度試してください";
const SEARCH_UNAVAILABLE = "感想を探す機能は準備中です。時間をおいて、もう一度試してください";

/** 埋め込みを使うのに要るもの（Workers AI、D1、今の変換）。 */
const loadEmbedding = async () => {
  const transform = await currentTransform();
  if (transform instanceof Error) {
    return transform;
  }
  return { embed, store, transform };
};

export const postsRoutes = new Hono<SessionEnv>()
  // 曲を選んで投稿する。
  .post(
    "/",
    requireAuth,
    rateLimit("WRITE_RATE_LIMIT"),
    zValidator("json", createPostInput, (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: "入力が正しくありません。本文と曲を確認してください",
            issues: result.error.issues,
          },
          400,
        );
      }
    }),
    async (c) => {
      const post = await createPost({
        db,
        fetchSong,
        user: c.get("user"),
        ipAddress: c.req.header("cf-connecting-ip") ?? null,
        input: c.req.valid("json"),
      });
      if (post instanceof Error) {
        // 利用者が対処できるエラーだけ、そのメッセージを返す。それ以外はログに残して 500 にする。
        const { status, error } = matchErrorPartial<
          typeof post,
          { status: 422 | 500 | 503; error: string }
        >(
          post,
          {
            AppleSongNotFoundError: (e) => ({ status: 422, error: e.message }),
            SongWithoutIsrcError: (e) => ({ status: 422, error: e.message }),
            AppleMusicRateLimitError: (e) => ({ status: 503, error: e.message }),
          },
          (e) => {
            logError(e);
            return {
              status: 500,
              error: "投稿できませんでした。時間をおいて、もう一度試してください",
            };
          },
        );
        return c.json({ error }, status);
      }
      // 埋め込みは応答を返した後に作る。失敗しても投稿は成功のままで、埋め込みのバッチが後で補う。
      // ローカルでは埋め込み検索を使わないのでスキップする。
      if (!isLocalSimilarSimulationEnabled()) {
        c.executionCtx.waitUntil(embedNewPost(post));
      }
      return c.json(post, 201);
    },
  )
  // 短い言葉に近い感想を探す。/:id より前に置く（search を投稿の ID として扱わないため）。
  .get(
    "/search",
    requireAuth,
    rateLimit("READ_RATE_LIMIT"),
    zValidator("query", searchPostsQuery, (result, c) => {
      if (!result.success) {
        return c.json(
          { error: "探す言葉を 1〜140 文字で入力してください", issues: result.error.issues },
          400,
        );
      }
    }),
    async (c) => {
      if (isLocalSimilarSimulationEnabled()) {
        const posts = await simulateLocalSimilarPosts();
        return c.json({ posts });
      }
      const embedding = await loadEmbedding();
      if (embedding instanceof Error) {
        logError(embedding);
        return c.json({ error: SEARCH_UNAVAILABLE }, 503);
      }
      const posts = await searchPosts({
        db,
        embedding,
        text: c.req.valid("query").q,
        viewerId: c.get("user").id,
      });
      if (posts instanceof Error) {
        logError(posts);
        if (posts instanceof EmbeddingUnavailableError) {
          return c.json({ error: SEARCH_UNAVAILABLE }, 503);
        }
        return c.json({ error: INTERNAL_ERROR }, 500);
      }
      return c.json({ posts });
    },
  )
  // 投稿 1 件。
  .get("/:id", requireAuth, rateLimit("READ_RATE_LIMIT"), async (c) => {
    const post = await getPost({ db, postId: c.req.param("id"), viewerId: c.get("user").id });
    if (post instanceof PostNotFoundError) {
      return c.json({ error: post.message }, 404);
    }
    if (post instanceof Error) {
      logError(post);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    return c.json(post);
  })
  // 投稿に近い感想を 3 件返す。投稿の直後に出す。sameSong=include なら、同じ曲の感想も含める。
  .get(
    "/:id/similar",
    requireAuth,
    rateLimit("READ_RATE_LIMIT"),
    zValidator("query", similarPostsQuery, (result, c) => {
      if (!result.success) {
        return c.json(
          { error: "sameSong は include か exclude にしてください", issues: result.error.issues },
          400,
        );
      }
    }),
    async (c) => {
      const includeSameSong = c.req.valid("query").sameSong === "include";
      if (isLocalSimilarSimulationEnabled()) {
        const result = await getLocalSimulatedSimilarPosts({
          db,
          postId: c.req.param("id"),
          viewerId: c.get("user").id,
          includeSameSong,
          simulate: simulateLocalSimilarPosts,
        });
        if (result instanceof PostNotFoundError) {
          return c.json({ error: result.message }, 404);
        }
        if (result instanceof Error) {
          logError(result);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.json(result);
      }
      const embedding = await loadEmbedding();
      if (embedding instanceof Error) {
        logError(embedding);
        return c.json({ error: SEARCH_UNAVAILABLE }, 503);
      }
      const result = await getSimilarPosts({
        db,
        embedding,
        postId: c.req.param("id"),
        viewerId: c.get("user").id,
        includeSameSong,
      });
      if (result instanceof PostNotFoundError) {
        return c.json({ error: result.message }, 404);
      }
      if (result instanceof Error) {
        logError(result);
        if (result instanceof EmbeddingUnavailableError) {
          return c.json({ error: SEARCH_UNAVAILABLE }, 503);
        }
        return c.json({ error: INTERNAL_ERROR }, 500);
      }
      return c.json(result);
    },
  )
  // 自分の投稿の公開範囲（公開・非公開）を変える。
  .patch(
    "/:id",
    requireAuth,
    rateLimit("WRITE_RATE_LIMIT"),
    zValidator("json", updatePostInput, (result, c) => {
      if (!result.success) {
        return c.json(
          { error: "visibility は public か private にしてください", issues: result.error.issues },
          400,
        );
      }
    }),
    async (c) => {
      const updated = await setPostVisibility({
        db,
        postId: c.req.param("id"),
        userId: c.get("user").id,
        visibility: c.req.valid("json").visibility,
      });
      if (updated instanceof PostNotFoundError) {
        return c.json({ error: updated.message }, 404);
      }
      if (updated instanceof Error) {
        logError(updated);
        return c.json({ error: INTERNAL_ERROR }, 500);
      }
      return c.json(updated);
    },
  )
  // 自分の投稿を削除する。
  .delete("/:id", requireAuth, rateLimit("WRITE_RATE_LIMIT"), async (c) => {
    const deleted = await deletePost({ db, postId: c.req.param("id"), userId: c.get("user").id });
    if (deleted instanceof PostNotFoundError) {
      return c.json({ error: deleted.message }, 404);
    }
    if (deleted instanceof Error) {
      logError(deleted);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    return c.body(null, 204);
  })
  // いいねを付ける。付け済みでも 200 を返す。
  .put("/:id/like", requireAuth, rateLimit("LIKE_RATE_LIMIT"), async (c) => {
    const like = await setLike({
      db,
      userId: c.get("user").id,
      postId: c.req.param("id"),
      liked: true,
    });
    if (like instanceof PostNotFoundError) {
      return c.json({ error: like.message }, 404);
    }
    if (like instanceof Error) {
      logError(like);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    return c.json(like);
  })
  // いいねを外す。付けていなくても 200 を返す。
  .delete("/:id/like", requireAuth, rateLimit("LIKE_RATE_LIMIT"), async (c) => {
    const like = await setLike({
      db,
      userId: c.get("user").id,
      postId: c.req.param("id"),
      liked: false,
    });
    if (like instanceof PostNotFoundError) {
      return c.json({ error: like.message }, 404);
    }
    if (like instanceof Error) {
      logError(like);
      return c.json({ error: INTERNAL_ERROR }, 500);
    }
    return c.json(like);
  });
