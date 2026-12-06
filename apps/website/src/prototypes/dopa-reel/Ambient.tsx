import { useEffect, useRef } from "react";
import { BudouxText } from "../../landing/BudouxText";
import { artwork, similarPosts } from "../post-feed/data";
import { ScrollHint, SlideActions } from "../post-feed/Shared";
import { useActiveSlide } from "../post-feed/use-active-slide";
import { useEdgeColor } from "../post-feed/use-edge-color";
import { ReelChrome } from "./ReelChrome";
import { useReelPlayback } from "./reel-playback";
import { createMotion } from "./motion";
import { useStageEdge } from "./use-stage-edge";
import type { ReelProps } from "./reel-playback";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * Ambient: 色を MMCQ の 4 色ではなく、ジャケット写真そのものから取る。
 * 写真を大きくぼかして画面いっぱいに敷き、ゆっくり回す。どこにも縁がない光だけで画面を満たす。
 */
export function Ambient({ audio, hero, onClose, start }: ReelProps) {
  const reduce = useReducedMotion();
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useStageEdge(rootRef, scrollerRef, active);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  useEdgeColor("#0b0b0c");
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const lightRef = useRef<HTMLDivElement | null>(null);
  const pulseRefs = useRef<Array<HTMLDivElement | null>>([]);

  // 動かし方は motion.ts の対応表に従う。曲が鳴っていないあいだは止まる。
  useEffect(() => {
    if (reduce) {
      return;
    }
    let raf = 0;
    const step = createMotion(audio);
    const tick = (now: number) => {
      const m = step(now);
      const light = lightRef.current;
      if (light) {
        // 灯る（明るさ）＋呼吸（大きさ）＋漂う（位置）＋巡る（回転：1 拍で 6 度）。
        light.style.opacity = String(0.6 + m.light * 0.4);
        // 漂う分（最大 2vmax）だけずれても画面の端が空かないよう、少し大きくしておく。
        light.style.scale = String(1.12 + m.breath * 0.05);
        light.style.translate = `${m.drift.x * 2}vmax ${m.drift.y * 2}vmax`;
        const angle = m.travel * 6;
        for (const img of light.querySelectorAll<HTMLElement>(".xa-layer[data-on] .xa-blur")) {
          img.style.rotate = `${img.classList.contains("xa-blur-b") ? -angle * 0.7 : angle}deg`;
        }
      }
      const pulse = pulseRefs.current[activeRef.current];
      if (pulse) {
        // 打つ（はねる）。
        pulse.style.transform = `translateY(${-m.impact * 5}px)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce]);

  return (
    <div ref={rootRef} className="xr-root xa-root">
      <div ref={lightRef} className="xa-light" aria-hidden="true">
        {similarPosts.map((post, i) => (
          <div key={post.id} className="xa-layer" data-on={i === active || undefined}>
            <img className="xa-blur xa-blur-a" src={artwork(post.song.artworkUrl, 100)} alt="" />
            <img className="xa-blur xa-blur-b" src={artwork(post.song.artworkUrl, 100)} alt="" />
          </div>
        ))}
      </div>
      <div className="xr-grain" aria-hidden="true" />
      <ReelChrome audio={audio} onClose={() => onClose(active)} />
      <div ref={scrollerRef} className="pf-scroller">
        {similarPosts.map((post, i) => (
          <section
            key={post.id}
            data-index={i}
            data-seen={seen.has(i) || undefined}
            className="pf-slide xa-slide"
          >
            <div className="xa-body">
              <div
                ref={(el) => {
                  pulseRefs.current[i] = el;
                }}
                className="xa-pulse x-stage"
              >
                <img
                  className={`xa-jacket${hero && i === active ? " dr-hero" : ""}`}
                  src={artwork(post.song.artworkUrl, 600)}
                  alt={`${post.song.title} のジャケット`}
                  width={600}
                  height={600}
                  draggable={false}
                />
              </div>
              <div className="xa-text">
                <div className="xa-song">
                  <strong>{post.song.title}</strong>
                  <span>{post.song.artistName}</span>
                </div>
                <p className="xa-quote">
                  <BudouxText text={post.content} />
                </p>
                <div className="xa-meta">
                  <span>{post.author}</span>
                  <SlideActions post={post} className="xa-actions" />
                </div>
                {i === 0 ? <ScrollHint show={seen.size === 1} className="xr-hint" /> : null}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
