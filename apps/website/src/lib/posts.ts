import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { PostVisibility } from "db/constants";
import type { InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { toMutationFn, toQueryFn } from "#/lib/query";

export type PostView = InferResponseType<(typeof client.api.posts)[":id"]["$get"], 200>;
export type SimilarPostsResponse = InferResponseType<
  (typeof client.api.posts)[":id"]["similar"]["$get"],
  200
>;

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
