import type { ReelPost } from "app-core/playback";
import { createCompoundContext } from "compound";
import type { ComponentRef, RefObject } from "react";
import type { ScrollView } from "react-native";

type ReelContextState = {
  posts: ReadonlyArray<ReelPost>;
  isLoading: boolean;
  /** いま見ているスライドの番号。 */
  active: number;
  /** 一度画面に入ったスライドの番号。入ったときだけ、ジャケットと文字を出す動きを付ける。 */
  seen: ReadonlySet<number>;
  muted: boolean;
};

type ReelContextActions = {
  close: () => void;
  toggleMute: () => void;
  /** スクロールで見ているスライドが替わったときに呼ぶ。 */
  setActive: (index: number) => void;
};

export type ReelContextValue = {
  state: ReelContextState;
  actions: ReelContextActions;
  meta: { scrollRef: RefObject<ComponentRef<typeof ScrollView> | null>; slideHeight: number };
};

export const [ReelContext, useReelContext] = createCompoundContext<ReelContextValue>(
  "Reel のパーツは ReelProvider の中で使ってください",
);
