import { useChat } from "./ChatContext";
import { useListeningLog } from "./listening/ListeningLogContext";

/**
 * 感想を書く入力欄にフォーカスがあるか（曲を選ぶ前も含む）を返す。
 * 入力中は背景が邪魔になるので、ヘッダー・カレンダー・聴いた曲・案内を隠す判断に使う。
 * キーボードの開閉の検知を待たず、フォーカスした時点で隠す。
 */
export function useWritingReview(): boolean {
  const { state: chatState } = useChat();
  const { state: listeningState } = useListeningLog();
  return listeningState.composerMode === "review" && chatState.inputFocused;
}
