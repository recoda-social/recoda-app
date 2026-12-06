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
import { mixHex } from "./soft";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * Depth: スライドとスライドのあいだの動きを主役にする。
 * 指で送っている途中、いまのカードは奥へ沈み、次のカードが上に重なる。
 * 背景の光の色は、指の位置に合わせて前の曲の色から次の曲の色へ連続して移る。
 */
export function Depth({ audio, palette, hero, onClose, start }: ReelProps) {
  const reduce = useReducedMotion();
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useStageEdge(rootRef, scrollerRef, active);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  useEdgeColor("#0b0b0c");
  const bgRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const jacketRefs = useRef<Array<HTMLDivElement | null>>([]);
  const paletteRef = useRef(palette);
  useEffect(() => {
    paletteRef.current = palette;
  }, [palette]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) {
      return;
    }
    let raf = 0;
    const step = createMotion(audio);
    const tick = () => {
      const h = root.clientHeight || 1;
      const pos = root.scrollTop / h;
      const i = Math.max(0, Math.min(similarPosts.length - 1, Math.floor(pos)));
      const f = Math.min(1, Math.max(0, pos - i));
      const a = paletteRef.current(similarPosts[i]?.song.artworkUrl ?? "");
      const b = paletteRef.current(
        similarPosts[i + 1]?.song.artworkUrl ?? similarPosts[i]?.song.artworkUrl ?? "",
      );
      const bg = bgRef.current;
      if (bg) {
        bg.style.setProperty("--x1", mixHex(a.vivid[0], b.vivid[0], f));
        bg.style.setProperty("--x2", mixHex(a.vivid[1], b.vivid[1], f));
        // 動かし方は motion.ts の対応表に従う：巡る（回転）＋呼吸（大きさ）＋打つ（はねる）＋漂う＋灯る。
        const m = step(performance.now());
        if (!reduce) {
          bg.style.transform = `translate(${m.drift.x * 2}vmax, ${m.drift.y * 2 - m.impact * 1.5}vmax) rotate(${m.travel * 5}deg) scale(${1 + m.breath * 0.05})`;
        }
        bg.style.opacity = String(0.7 + m.light * 0.3);
      }
      if (!reduce) {
        cardRefs.current.forEach((card, j) => {
          const p = j - pos;
          if (!card || Math.abs(p) > 1.2) {
            return;
          }
          if (p < 0) {
            // 上へ送られるカードは、半分の速さでしか上がらず、小さく暗くなって奥へ沈む。
            const t = Math.min(1, -p);
            card.style.transform = `translateY(${t * h * 0.55}px) scale(${1 - t * 0.14})`;
            card.style.opacity = String(Math.max(0, 1 - t * 1.6));
          } else {
            card.style.transform = "";
            card.style.opacity = "";
          }
          const jacket = jacketRefs.current[j];
          if (jacket) {
            // 下から来るジャケットは、手前に倒れた状態から起き上がる。
            const t = Math.min(1, Math.max(0, p));
            jacket.style.transform = `perspective(900px) rotateX(${t * 24}deg)`;
          }
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce, scrollerRef]);

  return (
    <div ref={rootRef} className="xr-root xd-root">
      <div className="xd-bg-wrap" aria-hidden="true">
        <div ref={bgRef} className="xd-bg">
          <div className="xd-pool xd-pool-1" />
          <div className="xd-pool xd-pool-2" />
        </div>
      </div>
      <div className="xr-grain" aria-hidden="true" />
      <ReelChrome audio={audio} onClose={() => onClose(active)} />
      <div ref={scrollerRef} className="pf-scroller">
        {similarPosts.map((post, i) => (
          <section
            key={post.id}
            data-index={i}
            data-seen={seen.has(i) || undefined}
            className="pf-slide xd-slide"
          >
            <div
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              className="xd-card"
            >
              <div
                ref={(el) => {
                  jacketRefs.current[i] = el;
                }}
                className="xd-tilt x-stage"
              >
                <img
                  className={`xd-jacket${hero && i === active ? " dr-hero" : ""}`}
                  src={artwork(post.song.artworkUrl, 600)}
                  alt={`${post.song.title} のジャケット`}
                  width={600}
                  height={600}
                  draggable={false}
                />
              </div>
              <div className="xd-song">
                <strong>{post.song.title}</strong>
                <span>{post.song.artistName}</span>
              </div>
              <p className="xd-quote">
                <BudouxText text={post.content} />
              </p>
              <div className="xd-meta">
                <span>{post.author}</span>
                <SlideActions post={post} className="xd-actions" />
              </div>
              {i === 0 ? <ScrollHint show={seen.size === 1} className="xr-hint" /> : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
