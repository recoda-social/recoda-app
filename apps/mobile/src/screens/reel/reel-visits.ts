import { useSyncExternalStore } from "react";

/**
 * リールを一度開いた投稿の ID。web の ReelProvider の visited と同じく、一度開いたら自動では開かず、
 * チャットには似た感想の一覧を出す。アプリを閉じるまで覚えておく。
 */
let visited: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

export function markReelVisited(postId: string) {
  if (visited.has(postId)) {
    return;
  }
  visited = new Set([...visited, postId]);
  for (const listener of listeners) {
    listener();
  }
}

export function useReelVisited(postId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => visited.has(postId),
  );
}
