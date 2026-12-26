import type { PostView } from "app-core";
import type { ReelPost } from "app-core/playback";
import { createCompoundContext } from "compound";
import type { PreviewTrack } from "@/providers/PreviewAudioProvider.tsx";

/** 投稿と返信の 1 組の状態。似た感想は、投稿の ID からクエリで読む（web の SimilarPostsProvider と同じ）。 */
type ChatTurnState = {
  post: PostView;
  /** 投稿をまだ保存している最中か。 */
  pending: boolean;
  songTitle: string;
  /** 似た感想を、まだ 1 度も受け取らずに読み込んでいる最中か。 */
  searching: boolean;
  similarPosts: ReadonlyArray<PostView>;
  /** リールで見せられる感想。 */
  reelPosts: ReadonlyArray<ReelPost>;
  /** 似た感想の ID ごとの試聴。試聴の URL がまだ届いていない感想は入っていない。 */
  previewTracks: ReadonlyMap<string, PreviewTrack>;
  error: string | null;
  /** 初めての結果か。初めてなら、ジャケットを配り終えたところでリールを自動で開く。 */
  autoOpen: boolean;
  /** 似た感想の一覧を出すか。リールを一度見たあと（またはリールで見せられる感想がないとき）に出す。 */
  showList: boolean;
};

type ChatTurnActions = {
  openReel: () => void;
  /** 入力欄に書いている、キーボードが開いている、アプリが裏にある、別の画面へ移っているときは開かない。 */
  openReelIfIdle: () => void;
};

export type ChatTurnContextValue = {
  state: ChatTurnState;
  actions: ChatTurnActions;
  meta: Record<string, never>;
};

export const [ChatTurnContext, useChatTurn] = createCompoundContext<ChatTurnContextValue>(
  "ChatTurn のパーツは ChatTurn.Provider の中で使ってください",
);
