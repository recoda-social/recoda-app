import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AppToasts } from "#/shell/AppToasts";
import { usePreviewPlayer } from "#/songs/preview-player";
import { PosterReelScreen } from "./PosterReel";
import { ReelAudio } from "./reel-audio";
import type { ReelSession } from "./reel-posts";
import { ReelContext } from "./ReelContext";
import { useReducedMotion } from "./use-reduced-motion";
import { swapScreens } from "./view-transition";

/** リールの n 番目のジャケット。開くとき・閉じるときに、チャットのジャケットとつなぐ。 */
const stickerAt = (index: number) =>
  document.querySelector<HTMLElement>(`[data-reel-sticker="${index}"]`);

/**
 * 投稿のあとの音と、似た感想を縦に送って見るリールを持つ。
 * 似た感想が届いたらジャケットを出し、そのままリールへ移る。リールでは、いま見ている感想の曲の試聴を流す。
 */
export function ReelProvider({ children }: { children: ReactNode }) {
  const [audio] = useState(() => new ReelAudio());
  const [session, setSession] = useState<ReelSession | null>(null);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set());
  const decksRef = useRef<Map<string, HTMLElement> | null>(null);
  const reduce = useReducedMotion();
  const player = usePreviewPlayer();
  const playerStatus = player.state.status;

  useEffect(() => () => audio.stop(), [audio]);

  // 試聴やフル再生を始めたら、投稿のあとの音を止めて、音が重ならないようにする。
  useEffect(() => {
    if (playerStatus === "playing" && !session) {
      audio.stop();
    }
  }, [audio, playerStatus, session]);

  const prime = useCallback(() => audio.prime(), [audio]);

  const open = useCallback(
    (next: ReelSession, from: HTMLElement | null) => {
      setVisited((prev) => (prev.has(next.postId) ? prev : new Set([...prev, next.postId])));
      swapScreens({
        kind: "open",
        from,
        to: () => stickerAt(next.start),
        update: () => setSession(next),
        animate: !reduce,
      });
    },
    [reduce],
  );

  const close = useCallback(
    (activeIndex: number) => {
      audio.stop();
      const postId = session?.postId ?? "";
      swapScreens({
        kind: "close",
        from: stickerAt(Math.max(0, activeIndex)),
        to: () => decksRef.current?.get(postId) ?? null,
        update: () => setSession(null),
        animate: !reduce && activeIndex >= 0,
      });
    },
    [audio, reduce, session],
  );

  const registerDeck = useCallback((postId: string, el: HTMLElement | null) => {
    if (el) {
      if (decksRef.current === null) {
        decksRef.current = new Map();
      }
      decksRef.current.set(postId, el);
    } else {
      decksRef.current?.delete(postId);
    }
  }, []);

  const actions = useMemo(
    () => ({ prime, open, close, registerDeck }),
    [prime, open, close, registerDeck],
  );

  return (
    <ReelContext value={{ state: { session, visited }, actions, meta: { audio } }}>
      {children}
      {/* いいねの失敗を知らせるトースト。チャットの画面にはトーストの置き場がないので、リールに持たせる。 */}
      <AppToasts.Provider>
        <PosterReelScreen />
        <AppToasts.Viewport side="top" align="center" />
      </AppToasts.Provider>
    </ReelContext>
  );
}
