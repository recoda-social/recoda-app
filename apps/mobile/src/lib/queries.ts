import { infiniteQueryOptions, mutationOptions, queryOptions } from "@tanstack/react-query";
import type { CreatePostInput, UpdateProfileInput } from "app-core";
import { DetailedError } from "hono/client";
import { ApiResponseError, client, readApi } from "./api.ts";
import { fetchAppleSongsByIds } from "./apple-music.ts";
import { authClient } from "./auth-client.ts";
import { orThrow, toMutationFn, toQueryFn } from "./query.ts";
import { meStartupPrefetch } from "./startup-prefetch.ts";

async function fetchMe(signal: AbortSignal) {
  // cookie が無ければ、API は必ず 401 を返す。通信を待たずに、ログインしていないと決める
  // （cookie を読めなかったときは、これまでどおり API に聞く）
  const cookie = await authClient.getCookie().catch(() => null);
  if (cookie === "") {
    return null;
  }
  const result = await readApi(
    client.api.me.$get(undefined, {
      headers: meStartupPrefetch.headers,
      init: { ...meStartupPrefetch.init, signal },
    }),
  );
  meStartupPrefetch.release();
  if (
    result instanceof ApiResponseError &&
    result.cause instanceof DetailedError &&
    result.cause.statusCode === 401
  ) {
    return null;
  }
  return result;
}

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: toQueryFn(({ signal }) => fetchMe(signal)),
  staleTime: 60_000,
});

function createPost(input: CreatePostInput) {
  return readApi(client.api.posts.$post({ json: input }));
}

export const createPostMutation = mutationOptions({
  mutationFn: toMutationFn(createPost),
});

function fetchPost(postId: string, signal: AbortSignal) {
  return readApi(client.api.posts[":id"].$get({ param: { id: postId } }, { init: { signal } }));
}

export const postQuery = (postId: string) =>
  queryOptions({
    queryKey: ["posts", "detail", postId],
    queryFn: toQueryFn(({ signal }) => fetchPost(postId, signal)),
  });

function fetchSimilarPosts(postId: string, includeSameSong: boolean, signal: AbortSignal) {
  return readApi(
    client.api.posts[":id"].similar.$get(
      { param: { id: postId }, query: { sameSong: includeSameSong ? "include" : "exclude" } },
      { init: { signal } },
    ),
  );
}

const similarPostsKey = (postId: string) => ["posts", "similar", postId];

/** Apple Music の ID の一覧から、試聴の URL を含む曲の情報をまとめて取得する（web の catalogSongsQuery と同じ）。 */
export const catalogSongsQuery = (ids: ReadonlyArray<string>) => {
  const normalizedIds = Array.from(
    new Set(
      ids.flatMap((id) => {
        const trimmed = id.trim();
        return trimmed ? [trimmed] : [];
      }),
    ),
  ).sort();
  return queryOptions({
    queryKey: ["apple-music", "catalog-songs", normalizedIds],
    queryFn: toQueryFn(({ signal }) => fetchAppleSongsByIds(normalizedIds, signal)),
    enabled: normalizedIds.length > 0,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
};

export const similarPostsQuery = (postId: string, includeSameSong: boolean) =>
  queryOptions({
    queryKey: [...similarPostsKey(postId), includeSameSong],
    queryFn: toQueryFn(({ signal }) => fetchSimilarPosts(postId, includeSameSong, signal)),
  });

type BlindPostsQuery = {
  limit?: string;
  exclude?: string;
};

export function fetchBlindPosts(
  input: { limit?: number; exclude?: ReadonlyArray<string> },
  signal: AbortSignal,
) {
  const query: BlindPostsQuery = {};
  if (input.limit !== undefined) {
    query.limit = String(input.limit);
  }
  if (input.exclude && input.exclude.length > 0) {
    query.exclude = input.exclude.join(",");
  }
  return readApi(client.api.posts.blind.$get({ query }, { init: { signal } }));
}

export const sharePostMutation = mutationOptions({
  mutationFn: toMutationFn((postId: string) =>
    readApi(client.api.posts[":id"].share.$post({ param: { id: postId } })),
  ),
});

export const deletePostMutation = mutationOptions({
  mutationFn: toMutationFn((postId: string) =>
    readApi(client.api.posts[":id"].$delete({ param: { id: postId } })),
  ),
});

export const setPostLikeMutation = mutationOptions({
  mutationFn: toMutationFn(({ postId, liked }: { postId: string; liked: boolean }) =>
    readApi(
      liked
        ? client.api.posts[":id"].like.$put({ param: { id: postId } })
        : client.api.posts[":id"].like.$delete({ param: { id: postId } }),
    ),
  ),
});

export const profileQuery = (publicId: string) =>
  queryOptions({
    queryKey: ["users", "profile", publicId],
    queryFn: toQueryFn(({ signal }) =>
      readApi(client.api.users[":publicId"].$get({ param: { publicId } }, { init: { signal } })),
    ),
  });

export const authorPostsInfiniteQuery = (publicId: string) =>
  infiniteQueryOptions({
    queryKey: ["users", "posts", publicId],
    queryFn: ({ pageParam, signal }) =>
      orThrow(
        readApi(
          client.api.users[":publicId"].posts.$get(
            { param: { publicId }, query: pageParam ? { cursor: pageParam } : {} },
            { init: { signal } },
          ),
        ),
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

export const updateProfileMutation = mutationOptions({
  mutationFn: toMutationFn((input: UpdateProfileInput) =>
    readApi(client.api.me.$patch({ json: input })),
  ),
});

export const listeningLogsQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["listening-logs", from, to],
    queryFn: toQueryFn(({ signal }) =>
      readApi(client.api["listening-logs"].$get({ query: { from, to } }, { init: { signal } })),
    ),
  });

export const createListeningLogMutation = mutationOptions({
  mutationFn: toMutationFn((input: { songId: string; isrc: string; listenedOn: string }) =>
    readApi(client.api["listening-logs"].$post({ json: input })),
  ),
});

export const deleteListeningLogMutation = mutationOptions({
  mutationFn: toMutationFn((logId: string) =>
    readApi(client.api["listening-logs"][":id"].$delete({ param: { id: logId } })),
  ),
});
