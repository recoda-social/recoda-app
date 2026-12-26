import type { FavoriteColor, PostVisibility } from "db/constants";
import type { InferResponseType } from "hono/client";
import type { ApiClient } from "./api.ts";

export type PostView = InferResponseType<ApiClient["api"]["posts"][":id"]["$get"], 200>;
export type SharedPostView = InferResponseType<
  ApiClient["api"]["posts"][":id"]["shared"]["$get"],
  200
>;

export type Me = InferResponseType<ApiClient["api"]["me"]["$get"], 200>;
export type ProfileView = InferResponseType<ApiClient["api"]["users"][":publicId"]["$get"], 200>;
export type AuthorPostsPage = InferResponseType<
  ApiClient["api"]["users"][":publicId"]["posts"]["$get"],
  200
>;
export type ListeningLogView = InferResponseType<
  ApiClient["api"]["listening-logs"]["$get"],
  200
>["logs"][number];

export type FavoriteSongItem = ProfileView["favoriteSongs"][number];
export type FavoriteArtistItem = ProfileView["favoriteArtists"][number];

export type FavoriteDecoration = {
  comment: string | null;
  emoji: string | null;
  color: FavoriteColor | null;
};

export type CreatePostInput = {
  songId: string;
  isrc: string;
  content: string;
  listenedOn?: string;
  visibility?: PostVisibility;
};

export type UpdateProfileInput =
  | {
      name: string;
      bio?: string | null;
    }
  | {
      name?: string;
      bio: string | null;
    };

export type ReplaceFavoriteSongInput = FavoriteDecoration & {
  songId: string;
  isrc: string;
};

export type ReplaceFavoriteArtistInput = FavoriteDecoration & {
  artistId: string;
  name: string;
  artworkUrl?: string | null;
};

export type AppleArtwork = {
  url: string;
  width?: number;
  height?: number;
  bgColor?: string;
  textColor1?: string;
};

export type AppleSong = {
  id: string;
  attributes: {
    name: string;
    artistName: string;
    albumName?: string;
    isrc?: string;
    durationInMillis?: number;
    url?: string;
    artwork?: AppleArtwork;
    previews?: ReadonlyArray<{ url: string }>;
  };
};

export type AppleArtist = {
  id: string;
  attributes: {
    name: string;
    artwork?: AppleArtwork;
  };
};

export function artworkUrl(artwork: AppleArtwork | undefined, size = 300): string | null {
  if (!artwork?.url) {
    return null;
  }
  return artwork.url.replace("{w}", String(size)).replace("{h}", String(size));
}
