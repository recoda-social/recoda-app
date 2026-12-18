import type { Me } from "#/lib/auth";
import type { AppleArtist, AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import type {
  FavoriteArtistItem,
  FavoriteDecoration,
  FavoriteSongItem,
  ProfileView,
} from "#/lib/profile";
import { createCompoundContext } from "compound";
import type { AppQueryError } from "#/lib/query";

type ProfileState = {
  user: Me;
  profile: ProfileView | null;
  isProfilePending: boolean;
  profileError: string | null;
  posts: Array<PostView>;
  isPostsPending: boolean;
  postsError: string | null;
  hasNextPosts: boolean;
  isFetchingNextPosts: boolean;
  favoriteSongs: Array<FavoriteSongItem>;
  favoriteArtists: Array<FavoriteArtistItem>;
  catalogSongs: {
    byId: Map<string, AppleSong>;
    byIsrc: Map<string, AppleSong>;
  };
  /** 好きなアーティストの代表曲。アーティストの ID で引く */
  artistTopSongs: Map<string, AppleSong>;
  isUpdatingProfile: boolean;
  isSavingSongs: boolean;
  isSavingArtists: boolean;
  deletingPostId: string | null;
  likingPostId: string | null;
};

type ProfileActions = {
  updateProfile: (input: { name: string; bio: string }) => Promise<AppQueryError | undefined>;
  addFavoriteSong: (
    song: AppleSong,
    decoration: FavoriteDecoration,
  ) => Promise<AppQueryError | undefined>;
  updateFavoriteSong: (
    isrc: string,
    decoration: FavoriteDecoration,
  ) => Promise<AppQueryError | undefined>;
  removeFavoriteSong: (isrc: string) => Promise<AppQueryError | undefined>;
  moveFavoriteSong: (index: number, direction: -1 | 1) => Promise<AppQueryError | undefined>;
  addFavoriteArtist: (
    artist: AppleArtist,
    decoration: FavoriteDecoration,
  ) => Promise<AppQueryError | undefined>;
  updateFavoriteArtist: (
    artistId: string,
    decoration: FavoriteDecoration,
  ) => Promise<AppQueryError | undefined>;
  removeFavoriteArtist: (artistId: string) => Promise<AppQueryError | undefined>;
  moveFavoriteArtist: (index: number, direction: -1 | 1) => Promise<AppQueryError | undefined>;
  deletePost: (postId: string) => Promise<AppQueryError | undefined>;
  toggleLike: (postId: string, liked: boolean) => Promise<AppQueryError | undefined>;
  fetchMorePosts: () => void;
  recordPlayedSong: (song: { songId: string; isrc: string }) => void;
};

type ProfileMeta = {
  favoriteLimit: number;
  favoriteCommentMax: number;
  userNameMax: number;
  userBioMax: number;
};

export type ProfileContextValue = {
  state: ProfileState;
  actions: ProfileActions;
  meta: ProfileMeta;
};

export const [ProfileContext, useProfile] = createCompoundContext<ProfileContextValue>(
  "useProfile は ProfileProvider の中で使う",
);
