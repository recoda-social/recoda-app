import { useEffect, useRef } from "react";
import { loadDefaultJapaneseParser } from "budoux";
import { artwork, similarPosts } from "../post-feed/data";
import { ScrollHint, SlideActions } from "../post-feed/Shared";
import { useActiveSlide } from "../post-feed/use-active-slide";
import { useEdgeColor } from "../post-feed/use-edge-color";
import { ReelChrome } from "./ReelChrome";
import { useReelPlayback } from "./reel-playback";
import { createMotion } from "./motion";
import { useStageEdge } from "./use-stage-edge";
import type { ReelProps } from "./reel-playback";
import { softRadial } from "./soft";
import { useReducedMotion } from "./use-reduced-motion";

const parser = loadDefaultJapaneseParser();

/** 1 文節を灯す間隔の下限と上限（ms）。文節が多い感想ほど速く灯す。 */
const MIN_STEP = 380;
const MAX_STEP = 900;

/**
 * Lyric: 色ではなく、文字の出方で曲のリズムを見せる。
 * 感想を BudouX の文節に分け、歌詞のように 1 文節ずつ灯す。拍が来ると、次の文節を少し早めに灯す。
 * 背景は動かさず、ジャケットの色の淡い光だけにする。
 */
export function Lyric({ audio, palette, hero, onClose, start }: ReelProps) {
  const reduce = useReducedMotion();
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useStageEdge(rootRef, scrollerRef, active);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  const current = palette((similarPosts[active] ?? similarPosts[0])?.song.artworkUrl ?? "");
  useEdgeColor("#0b0b0c");
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const quoteRefs = useRef<Array<HTMLParagraphElement | null>>([]);
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let raf = 0;
    let slide = -1;
    let shown = 0;
    let nextAt = 0;
    const step = createMotion(audio);
    const tick = (now: number) => {
      const i = activeRef.current;
      if (i !== slide) {
        // 離れたスライドは、全文を灯したままにする。
        const left = quoteRefs.current[slide];
        if (left) {
          left.dataset.done = "";
        }
        slide = i;
        shown = 0;
        nextAt = now + 450;
      }
      const m = step(now);
      const beat = m.beat && m.strength >= 0.3;
      const box = quoteRefs.current[i];
      if (box && box.dataset.done === undefined) {
        const count = box.children.length;
        const step = Math.min(MAX_STEP, Math.max(MIN_STEP, 14_000 / Math.max(1, count)));
        if (reduce) {
          box.dataset.done = "";
        } else if (now >= nextAt || (beat && now >= nextAt - step * 0.6)) {
          const phrase = box.children[shown];
          if (phrase instanceof HTMLElement) {
            phrase.dataset.lit = "";
          }
          shown += 1;
          nextAt = now + step;
          if (shown >= count) {
            box.dataset.done = "";
          }
        }
      }
      if (glowRef.current && !reduce) {
        // 灯る（明るさ）＋呼吸（大きさ）。
        glowRef.current.style.opacity = String(0.3 + m.light * 0.5);
        glowRef.current.style.scale = String(1 + m.breath * 0.06);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce]);

  return (
    <div ref={rootRef} className="xr-root xl-root">
      <div className="xl-glow-wrap" aria-hidden="true">
        <div
          ref={glowRef}
          className="xl-glow"
          style={{ background: softRadial(current.vivid[0]) }}
        />
      </div>
      <div className="xr-grain" aria-hidden="true" />
      <ReelChrome audio={audio} onClose={() => onClose(active)} />
      <div ref={scrollerRef} className="pf-scroller">
        {similarPosts.map((post, i) => (
          <section
            key={post.id}
            data-index={i}
            data-seen={seen.has(i) || undefined}
            className="pf-slide xl-slide"
          >
            <div className="xl-body">
              <div className="x-stage">
                <img
                  className={`xl-jacket${hero && i === active ? " dr-hero" : ""}`}
                  src={artwork(post.song.artworkUrl, 300)}
                  alt={`${post.song.title} のジャケット`}
                  width={300}
                  height={300}
                  draggable={false}
                />
              </div>
              <div className="xl-song">
                <strong>{post.song.title}</strong>
                <span>{post.song.artistName}</span>
              </div>
              {/* タップすると、残りの文節をすべて灯す。 */}
              <p
                ref={(el) => {
                  quoteRefs.current[i] = el;
                }}
                className="xl-quote"
                onClick={(e) => {
                  e.currentTarget.dataset.done = "";
                }}
              >
                {parser.parse(post.content).map((phrase, k) => (
                  <span key={k} className="xl-ph">
                    {phrase}
                  </span>
                ))}
              </p>
              <div className="xl-meta">
                <span>{post.author}</span>
                <SlideActions post={post} className="xl-actions" />
              </div>
              {i === 0 ? <ScrollHint show={seen.size === 1} className="xr-hint" /> : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
