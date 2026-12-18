import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { PostVisibility } from "db/constants";
import type { InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { toMutationFn, toQueryFn } from "#/lib/query";

export type PostView = InferResponseType<(typeof client.api.posts)[":id"]["$get"], 200>;

export function createPost(input: {
  songId: string;
  isrc: string;
  content: string;
  listenedOn?: string;
  visibility?: PostVisibility;
}) {
  return readApi(client.api.posts.$post({ json: input }));
}

export const createPostMutation = mutationOptions({ mutationFn: toMutationFn(createPost) });

export function fetchPost(postId: string) {
  return readApi(client.api.posts[":id"].$get({ param: { id: postId } }));
}

export function fetchSimilarPosts(postId: string, includeSameSong: boolean) {
  return readApi(
    client.api.posts[":id"].similar.$get({
      param: { id: postId },
      query: { sameSong: includeSameSong ? "include" : "exclude" },
    }),
  );
}

type BlindPostsQuery = {
  limit?: string;
  exclude?: string;
};

/** ブラインドCDフィード用にランダムな公開投稿を取得する（未ログインでも可）。 */
export function fetchBlindPosts(input: { limit?: number; exclude?: ReadonlyArray<string> } = {}) {
  const query: BlindPostsQuery = {};
  if (input.limit !== undefined) {
    query.limit = String(input.limit);
  }
  if (input.exclude && input.exclude.length > 0) {
    query.exclude = input.exclude.join(",");
  }
  return readApi(client.api.posts.blind.$get({ query }));
}

/** チャットの案内に並べる、ほかの人の公開された感想。開くたびに並びが変わらないよう、取り直さない。 */
export const blindPostsPreviewQuery = queryOptions({
  queryKey: ["posts", "blind", "preview"],
  queryFn: toQueryFn(() => fetchBlindPosts({ limit: 3 })),
  staleTime: Number.POSITIVE_INFINITY,
});

export type BlindQuotaView = InferResponseType<typeof client.api.posts.blind.quota.$get, 200>;

/** ブラインドCDの当日開封残数を取得する（未ログインでも可）。 */
function fetchBlindQuota() {
  return readApi(client.api.posts.blind.quota.$get());
}

export const blindQuotaQuery = queryOptions({
  queryKey: ["posts", "blind", "quota"],
  queryFn: toQueryFn(() => fetchBlindQuota()),
});

/** ログインユーザーがブラインドCDを 1 枚開封したことを記録する。 */
export function consumeBlindOpen(postId: string) {
  return readApi(client.api.posts[":id"]["blind-open"].$post({ param: { id: postId } }));
}

export type SharedPostView = InferResponseType<
  (typeof client.api.posts)[":id"]["shared"]["$get"],
  200
>;

/** 共有済みの投稿と、似た感想の件数を取得する（未ログインでも可）。 */
function fetchSharedPost(postId: string) {
  return readApi(client.api.posts[":id"].shared.$get({ param: { id: postId } }));
}

export const sharedPostQuery = (postId: string) =>
  queryOptions({
    queryKey: ["posts", "shared", postId],
    queryFn: toQueryFn(() => fetchSharedPost(postId)),
    // 共有していない投稿は 404 になる。何度試しても変わらないので、再試行しない。
    retry: false,
  });

/** 自分の投稿を共有済みにする。非公開の投稿は公開になる。 */
function sharePost(postId: string) {
  return readApi(client.api.posts[":id"].share.$post({ param: { id: postId } }));
}

export const sharePostMutation = mutationOptions({ mutationFn: toMutationFn(sharePost) });

export const postQuery = (postId: string) =>
  queryOptions({
    queryKey: ["posts", "detail", postId],
    queryFn: toQueryFn(() => fetchPost(postId)),
  });

/** 投稿 postId に似た投稿のクエリのキーの先頭。「同じ曲を含めるか」の両方のクエリに当たる。 */
export const similarPostsKey = (postId: string) => ["posts", "similar", postId];

export const similarPostsQuery = (postId: string, includeSameSong: boolean) =>
  queryOptions({
    queryKey: [...similarPostsKey(postId), includeSameSong],
    queryFn: toQueryFn(() => fetchSimilarPosts(postId, includeSameSong)),
  });
