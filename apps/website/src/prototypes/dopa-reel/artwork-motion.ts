import { useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { heartBurst } from "./effects";
import { createMotion } from "./motion";
import type { ReelAudio } from "./reel-audio";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * Dopa のジャケットの動きを、ほかの見た目でも使えるようにしたもの。
 * 拍でジャケットがはね、拍ごとにふくらみ、低音で後ろの光が強まる。ダブルタップでハートが飛ぶ。
 */
export function useArtworkMotion(audio: ReelAudio, active: number, colors: ReadonlyArray<string>) {
  const reduce = useReducedMotion();
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const pulseRefs = useRef<Array<HTMLDivElement | null>>([]);
  const glowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fxRef = useRef<HTMLDivElement | null>(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  useEffect(() => {
    if (reduce) {
      return;
    }
    let raf = 0;
    const step = createMotion(audio);
    // 動かし方は motion.ts の対応表に従う：打つ（はねる）＋呼吸（大きさ）＋灯る（明るさ）。
    const tick = (now: number) => {
      const i = activeRef.current;
      const m = step(now);
      const pulse = pulseRefs.current[i];
      if (pulse) {
        pulse.style.transform = `translateY(${-m.impact * 6}px) scale(${1 + m.breath * 0.04})`;
      }
      const glow = glowRefs.current[i];
      if (glow) {
        glow.style.opacity = String(0.2 + m.light * 0.7);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce]);

  /** ジャケットを 320ms 以内に同じ場所で 2 回たたいたら、ハートを飛ばして onLike を呼ぶ。 */
  const onTap = (e: ReactPointerEvent<HTMLElement>, onLike: () => void) => {
    const now = performance.now();
    const prev = lastTap.current;
    const near = Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40;
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    if (now - prev.t < 320 && near && fxRef.current) {
      lastTap.current = { t: 0, x: 0, y: 0 };
      heartBurst(fxRef.current, e.clientX, e.clientY, colors, reduce);
      onLike();
    }
  };

  return { pulseRefs, glowRefs, fxRef, onTap };
}
