import { useEffect, useRef, useState } from "react";
import { BudouxText } from "../../landing/BudouxText";
import type { PointerEvent as ReactPointerEvent } from "react";
import { artwork, similarPosts } from "../post-feed/data";
import { useActiveSlide } from "../post-feed/use-active-slide";
import { heartBurst, pop, ripple } from "./effects";
import { useReelPlayback } from "./reel-playback";
import { createMotion } from "./motion";
import type { ReelProps } from "./reel-playback";
import { useReducedMotion } from "./use-reduced-motion";
import { MuteButton } from "./MuteButton";
import { ScrollHint } from "../post-feed/Shared";

/** 4 つの色の塊が回る道筋。speed は 1 拍で進む角度（ラジアン）、rx・ry は振れ幅（vmax）、spin は 1 拍で回る角度（度）。 */
const BLOB_PATHS = [
  { speed: 0.68, offset: 0, rx: 34, ry: 28, spin: 24 },
  { speed: -0.58, offset: 1.7, rx: 30, ry: 34, spin: -30 },
  { speed: 0.5, offset: 3.4, rx: 32, ry: 30, spin: 20 },
  { speed: -0.76, offset: 5.1, rx: 28, ry: 32, spin: -26 },
];

export function DopaReel({ audio, palette, hero, onClose, start }: ReelProps) {
  const reduce = useReducedMotion();
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const current = palette((similarPosts[active] ?? similarPosts[0])?.song.artworkUrl ?? "");
  const [d1, d2, d3, d4] = current.vivid;
  const [liked, setLiked] = useState<ReadonlySet<string>>(() => new Set());

  const activeRef = useRef(active);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const fxRef = useRef<HTMLDivElement | null>(null);
  const pulseRefs = useRef<Array<HTMLDivElement | null>>([]);
  const glowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rippleRefs = useRef<Array<HTMLDivElement | null>>([]);
  const fillRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const likeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });
  const rootRef = useRef<HTMLDivElement | null>(null);
  const blobRefs = useRef<Array<HTMLDivElement | null>>([]);

  // 動かし方は motion.ts の対応表に従う。曲が鳴っていないあいだは止まる。
  useEffect(() => {
    let raf = 0;
    const step = createMotion(audio);
    const tick = (now: number) => {
      const i = activeRef.current;
      const m = step(now);
      if (!reduce) {
        BLOB_PATHS.forEach((p, k) => {
          const blob = blobRefs.current[k];
          if (!blob) {
            return;
          }
          // 巡る（道筋を進む）＋打つ（拍で外へ押し出す）＋漂う。
          const a = m.travel * p.speed + p.offset;
          const reach = 1 + m.impact * 0.22;
          const x = Math.sin(a) * p.rx * reach + m.drift.x * 8;
          const y = Math.cos(a * 0.8 + p.offset) * p.ry * reach + m.drift.y * 8;
          // 楕円の塊を巡る向きに回し、色の境目の形を変え続ける（メッシュグラデーションの揺らぎ）。
          blob.style.transform = `translate(${x}vmax, ${y}vmax) rotate(${m.travel * p.spin}deg)`;
        });
        if (bgRef.current) {
          // 巡る（回転）＋呼吸（大きさ）＋灯る（明るさ）。
          bgRef.current.style.transform = `rotate(${m.travel * 2.5}deg) scale(${1.08 + m.breath * 0.06})`;
          bgRef.current.style.opacity = String(0.75 + m.light * 0.25);
        }
        const pulse = pulseRefs.current[i];
        if (pulse) {
          // 打つ（はねる）＋呼吸（ふくらむ）。
          pulse.style.transform = `translateY(${-m.impact * 6}px) scale(${1 + m.breath * 0.04})`;
        }
        const glow = glowRefs.current[i];
        if (glow) {
          glow.style.opacity = String(0.3 + m.light * 0.6);
        }
        if (m.beat && m.strength >= 0.3) {
          const ring = rippleRefs.current[i];
          if (ring) {
            ripple(ring);
          }
        }
      }
      fillRefs.current.forEach((fill, j) => {
        if (fill) {
          fill.style.transform = `scaleX(${j < i ? 1 : j > i ? 0 : audio.progress()})`;
        }
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce]);

  const like = (index: number, id: string, on: boolean) => {
    setLiked((prev) => {
      const next = new Set(prev);
      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
    const btn = likeRefs.current[index];
    if (btn && on && !reduce) {
      pop(btn);
    }
  };

  const onJacketTap = (e: ReactPointerEvent<HTMLDivElement>, index: number, id: string) => {
    const now = performance.now();
    const prev = lastTap.current;
    const near = Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40;
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
    if (now - prev.t < 320 && near && fxRef.current) {
      lastTap.current = { t: 0, x: 0, y: 0 };
      heartBurst(fxRef.current, e.clientX, e.clientY, current.vivid, reduce);
      like(index, id, true);
    }
  };

  return (
    <div
      ref={rootRef}
      className="dr-root"
      style={{ "--d1": d1, "--d2": d2, "--d3": d3, "--d4": d4, "--dbase": current.dominant }}
    >
      <div className="dr-bg" aria-hidden="true">
        <div ref={bgRef} className="dr-bg-scale">
          <div
            ref={(el) => {
              blobRefs.current[0] = el;
            }}
            className="dr-blob dr-blob-1"
          />
          <div
            ref={(el) => {
              blobRefs.current[1] = el;
            }}
            className="dr-blob dr-blob-2"
          />
          <div
            ref={(el) => {
              blobRefs.current[2] = el;
            }}
            className="dr-blob dr-blob-3"
          />
          <div
            ref={(el) => {
              blobRefs.current[3] = el;
            }}
            className="dr-blob dr-blob-4"
          />
        </div>
      </div>

      <div className="dr-chrome">
        <div className="dr-segments" aria-hidden="true">
          {similarPosts.map((post, i) => (
            <span key={post.id} className="dr-seg">
              <span
                ref={(el) => {
                  fillRefs.current[i] = el;
                }}
                className="dr-seg-fill"
              />
            </span>
          ))}
        </div>
        <div className="dr-chrome-row">
          <button
            type="button"
            className="dr-icon-btn"
            onClick={() => onClose(active)}
            aria-label="チャットに戻る"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M6 6l12 12M18 6L6 18"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
          <MuteButton audio={audio} className="dr-icon-btn" />
        </div>
      </div>

      <div ref={scrollerRef} className="dr-scroller">
        {similarPosts.map((post, i) => {
          const isLiked = liked.has(post.id);
          return (
            <section
              key={post.id}
              data-index={i}
              data-seen={seen.has(i) || undefined}
              className="dr-slide"
            >
              <div className="dr-stage-area">
                <div className="dr-stage">
                  <div
                    ref={(el) => {
                      glowRefs.current[i] = el;
                    }}
                    className="dr-glow"
                    style={{
                      background: `radial-gradient(closest-side, ${palette(post.song.artworkUrl).vivid[0]}, transparent)`,
                    }}
                  />
                  <div
                    ref={(el) => {
                      rippleRefs.current[i] = el;
                    }}
                    className="dr-ripple"
                    style={{ borderColor: palette(post.song.artworkUrl).vivid[1] }}
                  />
                  <div
                    ref={(el) => {
                      pulseRefs.current[i] = el;
                    }}
                    className="dr-pulse"
                    onPointerUp={(e) => onJacketTap(e, i, post.id)}
                  >
                    <img
                      className={`dr-jacket${hero && i === active ? " dr-hero" : ""}`}
                      src={artwork(post.song.artworkUrl, 600)}
                      alt={`${post.song.title} のジャケット`}
                      width={600}
                      height={600}
                      draggable={false}
                    />
                  </div>
                </div>
              </div>
              <div className="dr-text">
                <div className="dr-song">
                  <strong>{post.song.title}</strong>
                  <span>{post.song.artistName}</span>
                </div>
                <p className="dr-quote">
                  <BudouxText text={post.content} />
                </p>
                <div className="dr-meta">
                  <span className="dr-author">{post.author}</span>
                  <div className="dr-actions">
                    <button
                      ref={(el) => {
                        likeRefs.current[i] = el;
                      }}
                      type="button"
                      className="dr-action"
                      aria-pressed={isLiked}
                      aria-label={isLiked ? "いいねを取り消す" : "いいね"}
                      onClick={() => like(i, post.id, !isLiked)}
                    >
                      <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.3 1.1 5 3 1.7-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z"
                          fill={isLiked ? "currentColor" : "none"}
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                    <a
                      className="dr-action"
                      href={post.song.url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Apple Music で開く"
                    >
                      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          d="M9 18V6l11-2v12"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                        <circle cx="6.5" cy="18" r="2.5" fill="currentColor" />
                        <circle cx="17.5" cy="16" r="2.5" fill="currentColor" />
                      </svg>
                    </a>
                  </div>
                </div>
              </div>
              {i === 0 ? <ScrollHint show={seen.size === 1} className="dr-hint" /> : null}
            </section>
          );
        })}
      </div>

      <div ref={fxRef} className="dr-fx" aria-hidden="true" />
    </div>
  );
}
