import type { RefObject } from "react";
import { createCompoundContext } from "compound";
import type { PostView } from "#/lib/posts";

export type FocusTarget = {
  post: PostView;
  originRect: { left: number; top: number; width: number; height: number } | null;
  snapshotUrl: string | null;
};

type DiscoverState = {
  posts: ReadonlyArray<PostView>;
  isLoading: boolean;
  isFetchingMore: boolean;
  hasMore: boolean;
  errorMessage: string | null;
  authenticated: boolean;
  /** 未ログインで開封できる残りの枚数。ログインしているか、認証の確認中は null。 */
  guestRemaining: number | null;
  muted: boolean;
  focusedTarget: FocusTarget | null;
  focusedUnsealed: boolean;
  focusedPlaying: boolean;
  /** フォーカス中の CD の開封に、アカウント登録が必要か。 */
  focusedLocked: boolean;
  signupGateOpen: boolean;
};

type DiscoverActions = {
  loadMore: () => void;
  reload: () => void;
  shuffle: () => void;
  toggleMute: () => void;
  selectPost: (target: FocusTarget) => void;
  unsealFocused: () => void;
  toggleFocusedPlay: () => void;
  closeFocus: () => void;
  openSignupGate: () => void;
  closeGate: () => void;
  signInFromGate: () => void;
};

type DiscoverMeta = {
  scrollerRef: RefObject<HTMLDivElement | null>;
};

type DiscoverContextValue = {
  state: DiscoverState;
  actions: DiscoverActions;
  meta: DiscoverMeta;
};

export const [DiscoverContext, useDiscover] = createCompoundContext<DiscoverContextValue>(
  "useDiscover は Discover.Provider の中で使う",
);
