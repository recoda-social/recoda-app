import { matchErrorPartial, tryFn } from "errore";
import { Hono } from "hono";
import { requireAuth } from "../auth/session.ts";
import type { SessionEnv } from "../auth/session.ts";
import { EmbeddingUnavailableError } from "../embeddings/errors.ts";
import type { EmbeddingRuntime } from "../embeddings/runtime.ts";
import type { AppleMusicClient } from "../lib/apple-music/client.ts";
import type { Database } from "../lib/db.ts";
import { INTERNAL_ERROR, validateInput } from "../lib/http.ts";
import { logError } from "../lib/log.ts";
import type { RateLimitFactory } from "../lib/rate-limit/middleware.ts";
import { PostNotFoundError } from "./errors.ts";
import type { PostView } from "./local-similar.ts";
import {
  blindPostsQuery,
  createPostInput,
  searchPostsQuery,
  similarPostsQuery,
  updatePostInput,
} from "./schemas.ts";
import { consumeBlindOpen, getBlindQuota, getGuestBlindQuota } from "./usecases/blind-quota.ts";
import { createPost } from "./usecases/create-post.ts";
import { deletePost } from "./usecases/delete-post.ts";
import { getPost } from "./usecases/get-post.ts";
import { getSharedPost } from "./usecases/get-shared-post.ts";
import { setLike } from "./usecases/like-post.ts";
import { listBlindPosts } from "./usecases/list-blind-posts.ts";
import {
  getLocalSimulatedSimilarPosts,
  getSimilarPosts,
  searchPosts,
} from "./usecases/similar-posts.ts";
import { sharePost } from "./usecases/share-post.ts";
import { setPostVisibility } from "./usecases/update-post-visibility.ts";

const SEARCH_UNAVAILABLE = "感想を探す機能は準備中です。時間をおいて、もう一度試してください";

export type LocalSimilarPort = {
  enabled: () => boolean;
  simulate: () => Promise<Array<PostView>>;
};

export function createPostsRoutes({
  db,
  fetchSong,
  rateLimit,
  loadEmbedding,
  embedNewPost,
  localSimilar,
}: {
  db: Database;
  fetchSong: AppleMusicClient["fetchSong"];
  rateLimit: RateLimitFactory;
  loadEmbedding: EmbeddingRuntime["loadEmbedding"];
  embedNewPost: EmbeddingRuntime["embedNewPost"];
  localSimilar: LocalSimilarPort;
}) {
  return (
    new Hono<SessionEnv>()
      // 曲を選んで投稿する。
      .post(
        "/",
        requireAuth,
        rateLimit("WRITE_RATE_LIMIT"),
        validateInput(
          "json",
          createPostInput,
          "入力が正しくありません。本文と曲を確認してください",
        ),
        async (c) => {
          const post = await createPost({
            db,
            fetchSong,
            user: c.get("user"),
            ipAddress: c.req.header("cf-connecting-ip")?.trim() || null,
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
          if (!localSimilar.enabled()) {
            const ctx = tryFn(() => c.executionCtx);
            if (!(ctx instanceof Error)) {
              ctx.waitUntil(embedNewPost(post));
            }
          }
          return c.json(post, 201);
        },
      )
      // ブラインドCDの当日開封残数を返す。未ログインでも利用でき、ログイン時は投稿ボーナス（+3回）を含む残数を返す。
      .get("/blind/quota", rateLimit("READ_RATE_LIMIT"), async (c) => {
        const user = c.get("user");
        if (!user) {
          return c.json(getGuestBlindQuota());
        }
        const quota = await getBlindQuota({ db, userId: user.id });
        if (quota instanceof Error) {
          logError(quota);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.json(quota);
      })
      // ブラインドCDフィード用に、公開されている感想をランダムに返す。未ログインでも使える。
      // /:id より前に置く（blind を投稿の ID として扱わないため）。
      .get(
        "/blind",
        rateLimit("READ_RATE_LIMIT"),
        validateInput("query", blindPostsQuery, "クエリが正しくありません"),
        async (c) => {
          const { limit, exclude } = c.req.valid("query");
          const viewerId = c.get("user")?.id ?? null;
          const posts = await listBlindPosts({ db, viewerId, limit, excludeIds: exclude });
          if (posts instanceof Error) {
            logError(posts);
            return c.json({ error: INTERNAL_ERROR }, 500);
          }
          if (posts.length === 0 && localSimilar.enabled()) {
            const excluded = new Set(exclude);
            const fallback = (await localSimilar.simulate()).filter((p) => !excluded.has(p.id));
            return c.json({ posts: fallback.slice(0, limit) });
          }
          return c.json({ posts });
        },
      )
      // 短い言葉に近い感想を探す。/:id より前に置く（search を投稿の ID として扱わないため）。
      .get(
        "/search",
        requireAuth,
        rateLimit("READ_RATE_LIMIT"),
        validateInput("query", searchPostsQuery, "探す言葉を 1〜140 文字で入力してください"),
        async (c) => {
          if (localSimilar.enabled()) {
            const posts = await localSimilar.simulate();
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
      // 共有済みの投稿 1 件と、似た感想の件数。未ログインでも使える。回数制限は付けない（ADR 0028）。
      .get("/:id/shared", async (c) => {
        const result = await getSharedPost({ db, postId: c.req.param("id") });
        if (result instanceof PostNotFoundError) {
          return c.json({ error: result.message }, 404);
        }
        if (result instanceof Error) {
          logError(result);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.json(result);
      })
      // 自分の投稿を共有済みにする。非公開の投稿は公開にする。
      .post("/:id/share", requireAuth, rateLimit("WRITE_RATE_LIMIT"), async (c) => {
        const shared = await sharePost({
          db,
          postId: c.req.param("id"),
          userId: c.get("user").id,
        });
        if (shared instanceof PostNotFoundError) {
          return c.json({ error: shared.message }, 404);
        }
        if (shared instanceof Error) {
          logError(shared);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.json(shared);
      })
      // 投稿に近い感想を 3 件返す。投稿の直後に出す。sameSong=include なら、同じ曲の感想も含める。
      .get(
        "/:id/similar",
        requireAuth,
        rateLimit("READ_RATE_LIMIT"),
        validateInput("query", similarPostsQuery, "sameSong は include か exclude にしてください"),
        async (c) => {
          const includeSameSong = c.req.valid("query").sameSong === "include";
          if (localSimilar.enabled()) {
            const result = await getLocalSimulatedSimilarPosts({
              db,
              postId: c.req.param("id"),
              viewerId: c.get("user").id,
              includeSameSong,
              simulate: localSimilar.simulate,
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
        validateInput("json", updatePostInput, "visibility は public か private にしてください"),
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
        const deleted = await deletePost({
          db,
          postId: c.req.param("id"),
          userId: c.get("user").id,
        });
        if (deleted instanceof PostNotFoundError) {
          return c.json({ error: deleted.message }, 404);
        }
        if (deleted instanceof Error) {
          logError(deleted);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        return c.body(null, 204);
      })
      // ブラインドCDを1枚開封し、当日残数を消費する（開封済みの曲は消費しない）。
      .post("/:id/blind-open", requireAuth, rateLimit("WRITE_RATE_LIMIT"), async (c) => {
        const result = await consumeBlindOpen({
          db,
          userId: c.get("user").id,
          postId: c.req.param("id"),
        });
        if (result instanceof Error) {
          logError(result);
          return c.json({ error: INTERNAL_ERROR }, 500);
        }
        if (!result.allowed) {
          return c.json(
            {
              error: "今日の開封回数を使い切りました。感想を投稿すると 3 回追加されます",
              quota: result.quota,
            },
            403,
          );
        }
        return c.json(result);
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
      })
  );
}
