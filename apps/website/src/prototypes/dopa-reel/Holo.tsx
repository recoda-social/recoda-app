import { useEffect, useRef } from "react";
import { BudouxText } from "../../landing/BudouxText";
import { artwork, similarPosts } from "../post-feed/data";
import { ScrollHint, SlideActions } from "../post-feed/Shared";
import { useActiveSlide } from "../post-feed/use-active-slide";
import { useEdgeColor } from "../post-feed/use-edge-color";
import { ReelChrome } from "./ReelChrome";
import { useReelPlayback } from "./reel-playback";
import { createMotion } from "./motion";
import type { ReelProps } from "./reel-playback";
import { useStageEdge } from "./use-stage-edge";
import { useReducedMotion } from "./use-reduced-motion";
import { softRadial } from "./soft";

/** iOS は傾きを読む前に、ユーザーの操作の中で許可を求める必要がある。許可が出なければ指でのドラッグだけで傾ける。 */
type OrientationEventClass = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

async function askMotion() {
  const owner: OrientationEventClass = DeviceOrientationEvent;
  if (typeof owner.requestPermission !== "function") {
    return;
  }
  await owner
    .requestPermission()
    .catch((error: unknown) => new Error("傾きの許可を得られない", { cause: error }));
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Holo: ジャケットを手に持ったカードのように扱う。
 * 端末を傾けるか指でなぞると、カードが傾き、表面の光の反射とジャケットの色の箔が流れる。後ろの光は逆へずれて奥行きが出る。
 * 触らなくても、カードは 4 拍で一回りするように揺れ、拍ごとに左右交互にはじかれる。強い拍ほど大きく傾く。
 */
export function Holo({ audio, palette, hero, onClose, start }: ReelProps) {
  const reduce = useReducedMotion();
  const { scrollerRef, active, seen } = useActiveSlide(start);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useStageEdge(rootRef, scrollerRef, active);
  useReelPlayback({ audio, active, scrollerRef, onClose });
  useEdgeColor("#0b0b0c");
  const current = palette((similarPosts[active] ?? similarPosts[0])?.song.artworkUrl ?? "");
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const tilt = useRef({ x: 0, y: 0 });
  const asked = useRef(false);

  useEffect(() => {
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) {
        return;
      }
      tilt.current = { x: clamp(e.gamma / 25), y: clamp((e.beta - 45) / 25) };
    };
    window.addEventListener("deviceorientation", onOrient);
    return () => window.removeEventListener("deviceorientation", onOrient);
  }, []);

  // 動かし方は motion.ts の対応表に従う。曲が鳴っていないあいだは、指と端末の傾きでだけ動く。
  useEffect(() => {
    let raf = 0;
    let x = 0;
    let y = 0;
    // 打つ：拍の瞬間にカードをはじく量。ばねで 0 へ戻る。
    let kickX = 0;
    let kickY = 0;
    let velX = 0;
    let velY = 0;
    const step = createMotion(audio);
    const tick = (now: number) => {
      const m = step(now);
      if (m.beat) {
        velX += m.side * 0.45 * m.strength;
        velY -= 0.2 * m.strength;
      }
      velX += -kickX * 0.08;
      velY += -kickY * 0.08;
      velX *= 0.84;
      velY *= 0.84;
      kickX += velX * 0.35;
      kickY += velY * 0.35;
      // 傾く（指・端末）＋巡る（4 拍で一回り揺れる）＋打つ（はじき）。
      const sway = 0.18 * m.on;
      const tx = tilt.current.x + Math.sin((m.travel * Math.PI) / 2) * sway + kickX;
      const ty = tilt.current.y + Math.cos((m.travel * Math.PI) / 2) * sway * 0.6 + kickY;
      x += (tx - x) * 0.14;
      y += (ty - y) * 0.14;
      const card = cardRefs.current[activeRef.current];
      if (card) {
        if (!reduce) {
          // 呼吸は大きさだけ。
          card.style.transform = `perspective(800px) rotateX(${-y * 14}deg) rotateY(${x * 18}deg) scale(${1 + m.breath * 0.03})`;
        }
        card.style.setProperty("--hx", `${50 - x * 50}%`);
        card.style.setProperty("--hy", `${40 - y * 50}%`);
        card.style.setProperty("--foil", `${50 + x * 55}%`);
        // 灯る：反射と箔の明るさ。
        card.style.setProperty("--shine", String(0.35 + m.light * 0.4));
        card.style.setProperty("--foil-o", String(0.08 + m.light * 0.25 + Math.abs(x) * 0.12));
      }
      const glow = glowRef.current;
      if (glow && !reduce) {
        // 傾く（逆へずれる）＋漂う＋巡る（回転）＋呼吸（大きさ）。
        glow.style.transform = `translate(${-x * 40 + m.drift.x * 20}px, ${-y * 30 + m.drift.y * 20}px) rotate(${m.travel * 3}deg) scale(${1.05 + m.breath * 0.1})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce]);

  return (
    <div
      ref={rootRef}
      className="xr-root xh-root"
      onPointerDown={() => {
        if (!asked.current) {
          asked.current = true;
          void askMotion();
        }
      }}
    >
      <div className="xh-field" aria-hidden="true">
        <div ref={glowRef} className="xh-glow">
          <div className="xh-pool" style={{ background: softRadial(current.vivid[0]) }} />
          <div className="xh-pool xh-pool-2" style={{ background: softRadial(current.vivid[1]) }} />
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
            className="pf-slide"
          >
            <div className="xa-body">
              <div
                className="x-stage xh-stage"
                onPointerMove={(e) => {
                  // 指やマウスでなぞった位置で傾ける（傾きの許可がない端末や PC のため）。
                  const r = e.currentTarget.getBoundingClientRect();
                  tilt.current = {
                    x: clamp(((e.clientX - r.left) / r.width) * 2 - 1),
                    y: clamp(((e.clientY - r.top) / r.height) * 2 - 1),
                  };
                }}
              >
                <div
                  ref={(el) => {
                    cardRefs.current[i] = el;
                  }}
                  className="xh-card"
                >
                  <img
                    className={`xh-jacket${hero && i === active ? " dr-hero" : ""}`}
                    src={artwork(post.song.artworkUrl, 600)}
                    alt={`${post.song.title} のジャケット`}
                    width={600}
                    height={600}
                    draggable={false}
                  />
                  <div
                    className="xh-foil"
                    style={{
                      backgroundImage: `linear-gradient(115deg, transparent 10%, ${current.vivid[0]} 30%, ${current.vivid[1]} 45%, #fff 52%, ${current.vivid[2]} 60%, ${current.vivid[3]} 75%, transparent 90%)`,
                    }}
                  />
                  <div className="xh-shine" />
                </div>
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
