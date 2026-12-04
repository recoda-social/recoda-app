import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { createCompoundContext } from "#/lib/compound";

type PostDetailState = {
  post: PostView | null;
  isPostPending: boolean;
  /** 投稿の取得の失敗。API が返した失敗の文言は message に入っている。 */
  postError: Error | null;
  similarPosts: Array<PostView>;
  isSimilarPending: boolean;
  similarError: string | null;
  similarExpired: boolean;
  similarExpiresAt: string | null;
  includeSameSong: boolean;
};

type PostDetailActions = {
  setIncludeSameSong: (include: boolean) => void;
  lookupCatalogSong: (post: PostView) => AppleSong | undefined;
  recordPlayedSong: (song: { songId: string; isrc: string }) => void;
};

type PostDetailMeta = {
  postId: string;
};

export type PostDetailContextValue = {
  state: PostDetailState;
  actions: PostDetailActions;
  meta: PostDetailMeta;
};

export const [PostDetailContext, usePostDetail] = createCompoundContext<PostDetailContextValue>(
  "usePostDetail は PostDetailProvider の中で使う",
);
