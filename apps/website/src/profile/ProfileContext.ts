import type { Me } from "#/lib/auth";
import type { AppleArtist, AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import type {
  FavoriteArtistItem,
  FavoriteDecoration,
  FavoriteSongItem,
  ProfileView,
} from "#/lib/profile";
import { createCompoundContext } from "#/lib/compound";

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
  isUpdatingProfile: boolean;
  isSavingSongs: boolean;
  isSavingArtists: boolean;
  deletingPostId: string | null;
  likingPostId: string | null;
};

type ProfileActions = {
  updateProfile: (input: { name: string; bio: string }) => Promise<Error | undefined>;
  addFavoriteSong: (song: AppleSong, decoration: FavoriteDecoration) => Promise<Error | undefined>;
  updateFavoriteSong: (isrc: string, decoration: FavoriteDecoration) => Promise<Error | undefined>;
  removeFavoriteSong: (isrc: string) => Promise<Error | undefined>;
  moveFavoriteSong: (index: number, direction: -1 | 1) => Promise<Error | undefined>;
  addFavoriteArtist: (
    artist: AppleArtist,
    decoration: FavoriteDecoration,
  ) => Promise<Error | undefined>;
  updateFavoriteArtist: (
    artistId: string,
    decoration: FavoriteDecoration,
  ) => Promise<Error | undefined>;
  removeFavoriteArtist: (artistId: string) => Promise<Error | undefined>;
  moveFavoriteArtist: (index: number, direction: -1 | 1) => Promise<Error | undefined>;
  deletePost: (postId: string) => Promise<Error | undefined>;
  toggleLike: (postId: string, liked: boolean) => Promise<Error | undefined>;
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
