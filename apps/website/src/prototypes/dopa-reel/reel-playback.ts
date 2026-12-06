import { useEffect } from "react";
import type { RefObject } from "react";
import { similarPosts } from "../post-feed/data";
import type { Palette } from "../post-feed/palette";
import type { ReelAudio } from "./reel-audio";
import { usePagedScroll } from "./use-paged-scroll";
import { useReducedMotion } from "./use-reduced-motion";

/** チャットから開くリールが、どの見た目でも受け取るもの。 */
export type ReelProps = {
  audio: ReelAudio;
  palette: (template: string) => Palette;
  /** View Transitions で、いま見ているジャケットをデッキとつなぐか */
  hero: boolean;
  /** 何番目の感想から見せ始めるか */
  start: number;
  /** 閉じる。キーボードで閉じたときは -1 を渡す */
  onClose: (activeIndex: number) => void;
};

/**
 * どの見た目のリールにも共通の動き。
 * スライドが替わったら曲を替える、試聴が終わったら次へ送る、Esc で閉じる。
 */
export function useReelPlayback({
  audio,
  active,
  scrollerRef,
  onClose,
}: {
  audio: ReelAudio;
  active: number;
  scrollerRef: RefObject<HTMLDivElement | null>;
  onClose: (activeIndex: number) => void;
}) {
  const reduce = useReducedMotion();
  usePagedScroll(scrollerRef);

  useEffect(() => {
    const post = similarPosts[active];
    if (post) {
      audio.play(post.song.previewUrl, 1);
    }
    if ("vibrate" in navigator && active > 0) {
      navigator.vibrate(8);
    }
  }, [active, audio]);

  useEffect(() => {
    audio.setOnEnded(() => {
      const root = scrollerRef.current;
      if (root) {
        root.scrollBy({ top: root.clientHeight, behavior: reduce ? "instant" : "smooth" });
      }
    });
    return () => {
      audio.setOnEnded(null);
    };
  }, [audio, scrollerRef, reduce]);

  // Esc はキーボードの操作なので、動きを付けずにすぐ閉じる。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose(-1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
}
