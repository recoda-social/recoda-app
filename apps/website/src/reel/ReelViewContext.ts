import type { RefObject } from "react";
import { createCompoundContext } from "#/lib/compound";
import type { ReelPost } from "./reel-posts";

type ReelViewState = {
  /** リールに並べる感想 */
  posts: ReadonlyArray<ReelPost>;
  /** いま画面にあるスライドの番号 */
  active: number;
  /** 一度でも画面に入ったスライドの番号。入ったスライドだけ、ジャケットと文字を出す */
  seen: ReadonlySet<number>;
};

type ReelViewActions = {
  /** いま見ているスライドのジャケットへ縮めながら、リールを閉じる */
  close: () => void;
};

type ReelViewMeta = {
  /** スライドを縦に送るスクローラー */
  scrollerRef: RefObject<HTMLDivElement | null>;
};

/** 開いているリールの画面の状態。PosterReel のパーツが共有する。 */
export const [ReelViewContext, useReelView] = createCompoundContext<{
  state: ReelViewState;
  actions: ReelViewActions;
  meta: ReelViewMeta;
}>("useReelView は PosterReel.Root の中で使う");
