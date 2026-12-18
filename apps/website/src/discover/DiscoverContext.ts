import type { RefObject } from "react";
import { createCompoundContext } from "compound";
import type { PostView } from "#/lib/posts";
import type { BlindGateKind } from "./use-blind-quota";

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
  remaining: number | null;
  /** 月額プランを契約中か（ADR 0030）。 */
  premium: boolean;
  muted: boolean;
  focusedTarget: FocusTarget | null;
  focusedUnsealed: boolean;
  focusedPlaying: boolean;
  focusedGate: BlindGateKind | null;
  activeGate: BlindGateKind | null;
};

type DiscoverActions = {
  loadMore: () => void;
  reload: () => void;
  shuffle: () => void;
  toggleMute: () => void;
  selectPost: (target: FocusTarget) => void;
  unsealFocused: (source: "tap" | "peel") => void;
  toggleFocusedPlay: () => void;
  closeFocus: () => void;
  openQuotaGate: () => void;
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
