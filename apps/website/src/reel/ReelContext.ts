import type { AppleSong } from "#/lib/musickit";
import { createCompoundContext } from "#/lib/compound";
import type { ReelAudio } from "./reel-audio";
import type { ReelSession } from "./reel-posts";

type ReelState = {
  /** いま開いているリール。閉じているときは null */
  session: ReelSession | null;
  /** 一度リールを開いた、もとの投稿の ID。開いたことのある結果は、自動では開かない */
  visited: ReadonlySet<string>;
};

type ReelActions = {
  /** 投稿した曲を流し始める。送信のタップの中で呼ぶ */
  cue: (song: AppleSong) => void;
  /** リールを開く。from は円を広げ始めるジャケット */
  open: (session: ReelSession, from: HTMLElement | null) => void;
  /** リールを閉じる。キーボードで閉じたときは -1 を渡し、動きを付けない */
  close: (activeIndex: number) => void;
  /** 結果のジャケットの束を覚える。閉じるとき、円をそこへ縮める */
  registerDeck: (postId: string, el: HTMLElement | null) => void;
};

type ReelMeta = {
  audio: ReelAudio;
};

export const [ReelContext, useReel] = createCompoundContext<{
  state: ReelState;
  actions: ReelActions;
  meta: ReelMeta;
}>("useReel は ReelProvider の中で使う");
