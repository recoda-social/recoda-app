import type { PostView } from "app-core";
import { createCompoundContext } from "compound";

type PostDetailContextState = {
  isLoading: boolean;
  post: PostView | null;
  similarPosts: ReadonlyArray<PostView>;
  similarLoading: boolean;
  error: string | null;
  actionError: string | null;
  isMine: boolean;
};

type PostDetailContextActions = {
  goBack: () => void;
  toggleLike: () => void;
  share: () => void;
  remove: () => void;
  openReel: (postId: string) => void;
  openPost: (postId: string) => void;
  prefetchPost: (postId: string) => void;
};

export type PostDetailContextValue = {
  state: PostDetailContextState;
  actions: PostDetailContextActions;
  meta: Record<string, never>;
};

export const [PostDetailContext, usePostDetailContext] =
  createCompoundContext<PostDetailContextValue>(
    "PostDetail のパーツは PostDetailProvider の中で使ってください",
  );
