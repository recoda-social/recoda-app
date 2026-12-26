import type { PostView } from "app-core";
import { createCompoundContext } from "compound";

type DiscoverContextState = {
  posts: ReadonlyArray<PostView>;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  focusedPost: PostView | null;
  focusedUnsealed: boolean;
  muted: boolean;
};

type DiscoverContextActions = {
  openPost: (postId: string) => void;
  closeFocused: () => void;
  unsealFocused: () => void;
  openFocusedDetail: () => void;
  shuffle: () => void;
  retry: () => void;
  toggleMute: () => void;
};

export type DiscoverContextValue = {
  state: DiscoverContextState;
  actions: DiscoverContextActions;
  meta: Record<string, never>;
};

export const [DiscoverContext, useDiscoverContext] = createCompoundContext<DiscoverContextValue>(
  "Discover のパーツは DiscoverProvider の中で使ってください",
);
