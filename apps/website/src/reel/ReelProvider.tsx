import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { AppleSong } from "#/lib/musickit";
import { AppToasts } from "#/shell/AppToasts";
import { usePreviewPlayer } from "#/songs/preview-player";
import { PosterReel } from "./PosterReel";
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
 * 投稿した曲を流し、似た感想が届いたらその曲の目立つ拍でジャケットを出し、そのままリールへ移る。
 */
export function ReelProvider({ children }: { children: ReactNode }) {
  const [audio] = useState(() => new ReelAudio());
  const [session, setSession] = useState<ReelSession | null>(null);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set());
  const decks = useRef(new Map<string, HTMLElement>());
  const reduce = useReducedMotion();
  const player = usePreviewPlayer();
  const playerStatus = player.state.status;
  const { togglePlayPause } = player.actions;

  useEffect(() => () => audio.stop(), [audio]);

  // 試聴やフル再生を始めたら、投稿のあとの音を止めて、音が重ならないようにする。
  useEffect(() => {
    if (playerStatus === "playing" && !session) {
      audio.stop();
    }
  }, [audio, playerStatus, session]);

  const cue = useCallback(
    (song: AppleSong) => {
      const url = song.attributes.previews?.[0]?.url;
      if (!url) {
        return;
      }
      if (playerStatus === "playing") {
        togglePlayPause();
      }
      audio.cue(url);
    },
    [audio, playerStatus, togglePlayPause],
  );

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
        to: () => decks.current.get(postId) ?? null,
        update: () => setSession(null),
        animate: !reduce && activeIndex >= 0,
      });
    },
    [audio, reduce, session],
  );

  const registerDeck = useCallback((postId: string, el: HTMLElement | null) => {
    if (el) {
      decks.current.set(postId, el);
    } else {
      decks.current.delete(postId);
    }
  }, []);

  const actions = useMemo(
    () => ({ cue, open, close, registerDeck }),
    [cue, open, close, registerDeck],
  );

  return (
    <ReelContext value={{ state: { session, visited }, actions, meta: { audio } }}>
      {children}
      {session ? (
        // いいねの失敗を知らせるトースト。チャットの画面にはトーストの置き場がないので、リールに持たせる。
        <AppToasts.Provider>
          <PosterReel session={session} audio={audio} onClose={close} />
          <AppToasts.Viewport side="top" align="center" />
        </AppToasts.Provider>
      ) : null}
    </ReelContext>
  );
}
