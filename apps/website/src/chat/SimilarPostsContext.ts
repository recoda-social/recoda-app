import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { createCompoundContext } from "#/lib/compound";

type SimilarPostsState = {
  posts: Array<PostView>;
  isPending: boolean;
  /** 取得の失敗。API が返した失敗の文言は message に入っている。 */
  error: Error | null;
  includeSameSong: boolean;
};

type SimilarPostsActions = {
  setIncludeSameSong: (include: boolean) => void;
  lookupCatalogSong: (post: PostView) => AppleSong | undefined;
  recordPlayedSong: (song: { songId: string; isrc: string }) => void;
};

type SimilarPostsMeta = {
  postId: string;
  songTitle: string;
};

export type SimilarPostsContextValue = {
  state: SimilarPostsState;
  actions: SimilarPostsActions;
  meta: SimilarPostsMeta;
};

export const [SimilarPostsContext, useSimilarPosts] =
  createCompoundContext<SimilarPostsContextValue>(
    "useSimilarPosts は SimilarPostsProvider の中で使う",
  );
