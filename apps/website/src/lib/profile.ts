import { infiniteQueryOptions, mutationOptions, queryOptions } from "@tanstack/react-query";
import type { FavoriteColor } from "db/constants";
import type { InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";
import { orThrow, toMutationFn, toQueryFn } from "#/lib/query";

export type ProfileView = InferResponseType<(typeof client.api.users)[":publicId"]["$get"], 200>;
export type FavoriteSongItem = ProfileView["favoriteSongs"][number];
export type FavoriteArtistItem = ProfileView["favoriteArtists"][number];
export type AuthorPostsPage = InferResponseType<
  (typeof client.api.users)[":publicId"]["posts"]["$get"],
  200
>;

export type FavoriteDecoration = {
  comment: string | null;
  emoji: string | null;
  color: FavoriteColor | null;
};

type FavoriteDecorationInput = Omit<FavoriteDecoration, "color"> & {
  color?: FavoriteColor | null;
};

export type ReplaceFavoriteSongInput = FavoriteDecorationInput & {
  songId: string;
  isrc: string;
};

export type ReplaceFavoriteArtistInput = FavoriteDecorationInput & {
  artistId: string;
};

export function fetchProfile(publicId: string) {
  return readApi(client.api.users[":publicId"].$get({ param: { publicId } }));
}

export function fetchAuthorPosts(publicId: string, cursor: string | null) {
  return readApi(
    client.api.users[":publicId"].posts.$get({
      param: { publicId },
      query: cursor ? { cursor } : {},
    }),
  );
}

export const profileQuery = (publicId: string) =>
  queryOptions({
    queryKey: ["users", "profile", publicId],
    queryFn: toQueryFn(() => fetchProfile(publicId)),
  });

export const authorPostsInfiniteQuery = (publicId: string) =>
  infiniteQueryOptions({
    queryKey: ["users", "posts", publicId],
    initialPageParam: null,
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      orThrow(fetchAuthorPosts(publicId, pageParam)),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

export type UpdateProfileInput = { name: string; bio?: string } | { name?: string; bio: string };

export function updateProfile(input: UpdateProfileInput) {
  return readApi(client.api.me.$patch({ json: input }));
}

export function replaceFavoriteSongs(items: Array<ReplaceFavoriteSongInput>) {
  return readApi(client.api.me["favorite-songs"].$put({ json: { items } }));
}

export function replaceFavoriteArtists(items: Array<ReplaceFavoriteArtistInput>) {
  return readApi(client.api.me["favorite-artists"].$put({ json: { items } }));
}

export function deletePost(postId: string) {
  return readApi(client.api.posts[":id"].$delete({ param: { id: postId } }));
}

export function setPostLike(postId: string, liked: boolean) {
  return readApi(
    liked
      ? client.api.posts[":id"].like.$put({ param: { id: postId } })
      : client.api.posts[":id"].like.$delete({ param: { id: postId } }),
  );
}

export const updateProfileMutation = mutationOptions({ mutationFn: toMutationFn(updateProfile) });

export const replaceFavoriteSongsMutation = mutationOptions({
  mutationFn: toMutationFn(replaceFavoriteSongs),
});

export const replaceFavoriteArtistsMutation = mutationOptions({
  mutationFn: toMutationFn(replaceFavoriteArtists),
});

export const deletePostMutation = mutationOptions({ mutationFn: toMutationFn(deletePost) });

export const setPostLikeMutation = mutationOptions({
  mutationFn: toMutationFn(({ postId, liked }: { postId: string; liked: boolean }) =>
    setPostLike(postId, liked),
  ),
});
