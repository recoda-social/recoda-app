import { useEffect, useRef } from "react";
import { BudouxText } from "../../landing/BudouxText";
import { artwork, similarPosts } from "../post-feed/data";
import { ScrollHint, SlideActions } from "../post-feed/Shared";
import { useActiveSlide } from "../post-feed/use-active-slide";
import { useEdgeColor } from "../post-feed/use-edge-color";
import { ReelChrome } from "./ReelChrome";
import { useReelPlayback } from "./reel-playback";
import { keyOutMain, measureTone, toneFor } from "./luminance";
import { createMotion } from "./motion";
import type { Motion } from "./motion";
import type { ReelProps } from "./reel-playback";
import { useStageEdge } from "./use-stage-edge";
import { useReducedMotion } from "./use-reduced-motion";

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
/** 同時に広がる残像の上限。 */
const MAX_ECHOES = 8;
/** 主な色を引いたあとに残る光の量の基準。これより少ないジャケットは濃く、多いジャケットは薄く出す。 */
const LIGHT_TARGET = 0.17;
/** 濃さの倍率は 0.5〜2 倍に収める。 */
const clampGain = (v: number) => Math.max(0.5, Math.min(2, v));

/**
 * Echo: 拍ごとに、ジャケットのぼかした残像が外へ広がって消える。音が波になって出ていくように見せる。
 * 弱い拍も含めて毎拍で残像を出し、強い拍ほど大きく遠くへ広げる。拍のあいだも、ぼかした写真 2 枚がジャケットの周りを拍の速さで回る。
 * 輪や線は使わず、ジャケット写真そのものをぼかした光だけで動かす。
 */
/**
 * 揺らぎの付け方。偏りをならした光の残像（2 枚目以降）と後ろの光の動かし方だけが違う。
 * twist：拍ごとに傾きと中心を変え、左右交互にねじれながら広がる。
 * wave：水面のように、縦と横が交互に伸び縮みしながら広がる。回らない。
 * swirl：いつも同じ向きに大きく回り、渦を巻いて広がる。後ろの光も回り続ける。
 * orbit：光が出る場所が拍ごとにジャケットの周りを移る（黄金角ずつ）。毎拍、別の側から光が出る。
 * baton：光が出る場所を、指揮者が 4 拍子を振る形に沿わせる（1 拍目は下、2 は左、3 は右、4 は上）。
 *        光は前の拍の場所からいまの拍の場所へ振り抜けて広がり、小節の頭（1 拍目）はひときわ大きく出る。
 */
type Sway = "twist" | "wave" | "swirl" | "orbit" | "baton";

/** 指揮の振り方（4 拍子）。小節の何拍目に、光をどの向きへ振るか（画面の角度、右が 0 度・下が 90 度）。 */
const BATON = [90, 200, -20, -90];

export function Echo(props: ReelProps) {
  return <EchoView {...props} sway="twist" />;
}
export function EchoWave(props: ReelProps) {
  return <EchoView {...props} sway="wave" />;
}
export function EchoSwirl(props: ReelProps) {
  return <EchoView {...props} sway="swirl" />;
}
export function EchoOrbit(props: ReelProps) {
  return <EchoView {...props} sway="orbit" />;
}
export function EchoBaton(props: ReelProps) {
  return <EchoView {...props} sway="baton" />;
}

function EchoView({ audio, hero, onClose, start, sway }: ReelProps & { sway: Sway }) {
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
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const glowRef = useRef<HTMLImageElement | null>(null);
  const jacketRefs = useRef<Array<HTMLImageElement | null>>([]);
  const pulseRefs = useRef<Array<HTMLDivElement | null>>([]);
  const orbRefs = useRef<Array<HTMLImageElement | null>>([]);

  // 動かし方は motion.ts の対応表に従う。曲が鳴っていないあいだは止まる。
  useEffect(() => {
    let raf = 0;
    let shownSrc = "";
    let lightSrc = "";
    // 光の偏りをならした画像。後ろの光・周りを回る光・大きくぼかした残像に使う。
    let balancedSrc = "";
    // ジャケットの明るさによる光の見え方の差を打ち消す補正。測り終えるまでは補正しない。
    let gain = { filter: "", opacity: 1, haze: 1 };
    const step = createMotion(audio);
    const place = (el: HTMLElement, r: DOMRect) => {
      el.style.left = r.left + "px";
      el.style.top = r.top + "px";
      el.style.width = r.width + "px";
      el.style.height = r.height + "px";
    };
    // 打つ：毎拍、くっきりめの残像と、ぼかした大きな残像を重ねて出す。強い拍ほど遠くへ広がる。
    let turn = 1;
    let beats = 0;
    let spin = 0;
    // 指揮：直前の拍で光を振った向き（度）。
    let lastBaton = BATON[3] ?? -90;
    let batonNow = lastBaton;
    let downbeat = false;
    const emit = (r: DOMRect, src: string, even: string, m: Motion, field: HTMLElement) => {
      // 残像の濃さ・届く距離・枚数は、どれも拍の強さ（聞こえる跳ね）に比例させる。弱い拍は薄く近くで消える。
      // テンポが速いと残像の数が増え、同じ強さでも激しく見える。1 秒あたりの光の量が強さだけで決まるよう、
      // 1 拍が 650ms（約 92 BPM）より短い曲は、そのぶん 1 枚ずつを薄くする。
      const rate = Math.max(0.6, Math.min(1, m.period / 650));
      // 強い拍ほど伸びを鈍らせて、最大の激しさを抑える（強さ 1 でも 0.62 止まり、弱い拍はほぼそのまま）。
      const s = m.strength / (1 + 0.6 * m.strength);
      // 届く大きさは画面の広さから決める。ジャケットが小さくても、強い拍は画面の端まで届く。
      // side：左右の端に届く倍率。far：上下の端まで届く倍率。どちらもジャケットの半分の大きさが基準。
      const half = r.width / 2;
      const cx = r.left + half;
      const cy = r.top + half;
      const side = Math.max(cx, innerWidth - cx) / half;
      const far = Math.max(side, Math.max(cy, innerHeight - cy) / half);
      // 強さを 0〜1 に引き直す（s の最大は 1 / 1.6）。
      const k = Math.min(1, s * 1.6);
      // 揺らぎ：ならした光の残像は、拍ごとに向きを変え、ねじれながら広がる。
      // 拍ごとに回る向きを左右に入れ替え、傾きと中心のずれは毎回少しずつ変える。同じ残像は二度と出ない。
      turn = -turn;
      beats += 1;
      // 指揮：小節の何拍目かで向きを決める。分からないうちは数えた拍で代える。
      const inBar = m.bar >= 0 ? m.bar : (beats - 1) % 4;
      lastBaton = batonNow;
      batonNow = BATON[inBar] ?? 90;
      downbeat = inBar === 0;
      const tilt = (Math.random() - 0.5) * 30;
      const twist = turn * (8 + 10 * k);
      const shift = {
        x: (Math.random() - 0.5) * half * 0.3,
        y: (Math.random() - 0.5) * half * 0.3,
      };
      const layers = [
        {
          src,
          twist: 0,
          blur: 6,
          reach: 1.15 + (side * 1.1 - 1.15) * k,
          time: m.period * 1.6,
          // 弱い拍でも、くっきりした残像は見える濃さ（0.3）から始める。
          from: 0.3 + 0.7 * s,
        },
        // ならした光：毎拍、ジャケットの周り全体に均等に広がる。くっきりした残像が片側にしか出ないジャケットでも、周り全体が揺れる。
        {
          src: even,
          twist,
          blur: 22,
          reach: 1.4 + (side * 1.3 - 1.4) * k,
          time: m.period * 2.2,
          from: (0.25 + 0.45 * s) * gain.haze,
        },
      ];
      if (s >= 0.35) {
        layers.push({
          src: even,
          twist: twist * 1.5,
          blur: 30,
          reach: 1.5 + (far * 0.7 - 1.5) * k,
          time: m.period * 2.8,
          from: 0.6 * s * gain.haze,
        });
      }
      if (s >= 0.55) {
        layers.push({
          src: even,
          twist: twist * 2,
          blur: 50,
          reach: 2.2 + (far * 1.05 - 2.2) * k,
          time: m.period * 3,
          from: 0.35 * s * gain.haze,
        });
      }
      // 偏りをならした光の残像の動き。揺らぎの付け方ごとに違う。
      const swayFrames = (reach: number, opacity: number, amount: number): Array<Keyframe> => {
        if (sway === "wave") {
          // 縦長と横長を拍ごとに入れ替え、途中で逆に揺り戻す。
          const a = 1 + 0.18 * (0.5 + k);
          const b = 2 - a;
          const [x0, y0] = turn > 0 ? [a, b] : [b, a];
          return [
            { scale: "1 1", opacity },
            {
              scale: `${reach * 0.55 * y0} ${reach * 0.55 * x0}`,
              opacity: opacity * 0.7,
              offset: 0.4,
            },
            { scale: `${reach * x0} ${reach * y0}`, opacity: 0 },
          ];
        }
        if (sway === "swirl") {
          // いつも同じ向きに回る。拍ごとに回り始めの向きを進め、強い拍ほど大きく回る。
          spin += 25;
          const from = spin;
          const to = spin + Math.abs(amount) * 4;
          return [
            { scale: "1", rotate: `${from}deg`, opacity },
            { scale: String(reach), rotate: `${to}deg`, opacity: 0 },
          ];
        }
        if (sway === "baton") {
          // 前の拍の向きから、いまの拍の向きへ振り抜ける。1 拍目は大きく、遠くへ。
          const accent = downbeat ? 1.25 : 1;
          const from = (lastBaton * Math.PI) / 180;
          const to = (batonNow * Math.PI) / 180;
          const near = half * 0.4;
          const away = half * (0.6 + reach * 0.55) * accent;
          return [
            {
              scale: "0.9",
              translate: `${Math.cos(from) * near}px ${Math.sin(from) * near}px`,
              opacity: Math.min(1, opacity * accent),
            },
            {
              scale: String(reach * 0.45),
              translate: `${Math.cos(to) * near * 1.4}px ${Math.sin(to) * near * 1.4}px`,
              opacity: Math.min(1, opacity * accent * 0.85),
              offset: 0.3,
            },
            {
              scale: String(reach * 0.8 * accent),
              translate: `${Math.cos(to) * away}px ${Math.sin(to) * away}px`,
              opacity: 0,
            },
          ];
        }
        if (sway === "orbit") {
          // 光が出る場所を、拍ごとに黄金角（137.5 度）ずつ周りへ移す。出た側へ流れながら広がる。
          const angle = (beats * 137.5 * Math.PI) / 180;
          const ux = Math.cos(angle);
          const uy = Math.sin(angle);
          const near = half * 0.45;
          const away = half * (0.6 + reach * 0.5);
          return [
            { scale: "0.9", translate: `${ux * near}px ${uy * near}px`, opacity },
            { scale: String(reach * 0.8), translate: `${ux * away}px ${uy * away}px`, opacity: 0 },
          ];
        }
        return [
          { scale: "1", rotate: `${tilt}deg`, translate: `${shift.x}px ${shift.y}px`, opacity },
          {
            scale: String(reach),
            rotate: `${tilt + amount}deg`,
            translate: `${shift.x * 2}px ${shift.y * 2}px`,
            opacity: 0,
          },
        ];
      };
      for (const layer of layers) {
        if (field.childElementCount > MAX_ECHOES + 4) {
          return;
        }
        const echo = document.createElement("img");
        echo.className = "xe-echo";
        echo.src = layer.src;
        echo.alt = "";
        place(echo, r);
        echo.style.filter = `blur(${layer.blur}px) saturate(1.6) ${gain.filter}`;
        field.append(echo);
        const opacity = Math.min(1, layer.from * gain.opacity * rate);
        const anim = echo.animate(
          layer.twist
            ? swayFrames(layer.reach, opacity, layer.twist)
            : [
                { scale: "1", opacity },
                { scale: String(layer.reach), opacity: 0 },
              ],
          { duration: Math.min(3000, Math.max(700, layer.time)), easing: EASE_OUT },
        );
        anim.onfinish = () => echo.remove();
      }
    };
    const tick = (now: number) => {
      const i = activeRef.current;
      const jacket = jacketRefs.current[i];
      const field = fieldRef.current;
      const glow = glowRef.current;
      const m = step(now);
      if (jacket && field && glow) {
        const r = jacket.getBoundingClientRect();
        const src = artwork(similarPosts[i]?.song.artworkUrl ?? "", 100);
        if (src !== shownSrc) {
          shownSrc = src;
          gain = { filter: "", opacity: 1, haze: 1 };
          // 残像と後ろの光には、ジャケットの主な色を黒に置き換えた画像を使う。できるまでは光を出さない。
          lightSrc = "";
          balancedSrc = "";
          glow.removeAttribute("src");
          for (const orb of orbRefs.current) {
            orb?.removeAttribute("src");
          }
          void keyOutMain(src).then((keyedArt) => {
            if (keyedArt instanceof Error || shownSrc !== src) {
              return;
            }
            lightSrc = keyedArt.url;
            balancedSrc = keyedArt.balanced;
            glow.src = keyedArt.balanced;
            for (const orb of orbRefs.current) {
              if (orb) {
                orb.src = keyedArt.balanced;
              }
            }
            // 主な色を引いたあとに残る光の量で、濃さを揃える。
            // 残る光が少ないジャケット（共犯革命など）は濃く、多いジャケット（街並みがそのまま残るものなど）は薄くする。
            // KILLA（残る光 0.18）がほぼそのままになるよう、基準を 0.17 に置く。
            gain = {
              ...gain,
              opacity: clampGain((LIGHT_TARGET / Math.max(0.01, keyedArt.energy)) ** 1.3),
            };
          });
          // のっぺりしたジャケットは、大きくぼかした光を薄くする（色の調整はしない）。
          void measureTone(src).then((tone) => {
            if (!(tone instanceof Error) && shownSrc === src) {
              gain = { ...gain, haze: toneFor(tone).haze };
            }
          });
        }
        place(glow, r);
        // 灯る（明るさ）＋呼吸（大きさ）。
        // 土台の明るさは曲全体の勢いで決める。ゆったりした曲は、拍のないときの光も弱い。
        glow.style.opacity = String(
          (0.08 + m.drive * 0.3 + m.light * 0.15) * gain.opacity * (0.4 + 0.6 * gain.haze),
        );
        if (!reduce) {
          // 後ろの光は左右の端まで広げる（ジャケットが小さくても画面の端が寂しくならない）。
          const fill = Math.max(1.1, innerWidth / r.width);
          glow.style.scale = String(fill * (1.05 + m.breath * 0.06));
          // 揺らぎ：後ろの光はゆっくり回り、少し傾きが揺れる（拍の数で回る＋時間で漂う）。
          glow.style.rotate =
            sway === "swirl"
              ? `${m.travel * 12}deg`
              : sway === "wave"
                ? "0deg"
                : `${m.travel * 3 + m.drift.x * 6}deg`;
          if (sway === "wave") {
            // 波：後ろの光も縦横に呼吸する。
            const w = Math.sin(m.travel * Math.PI) * 0.06 * m.on;
            glow.style.scale = `${fill * (1.05 + m.breath * 0.06 + w)} ${fill * (1.05 + m.breath * 0.06 - w)}`;
          }
          // 巡る：ぼかした写真 2 枚が、ジャケットの周りを拍の速さで回る。漂う：中心が少しずれる。
          orbRefs.current.forEach((orb, k) => {
            if (!orb) {
              return;
            }
            const a = m.travel * 0.5 + k * Math.PI;
            const reach = innerWidth * 0.3;
            place(orb, r);
            orb.style.transform = `translate(${Math.cos(a) * reach + m.drift.x * 10}px, ${Math.sin(a) * reach * 0.6 + m.drift.y * 10}px) rotate(${m.travel * (k === 0 ? 5 : -5)}deg) scale(${1.6 + m.breath * 0.15})`;
            orb.style.opacity = String(
              (0.03 + m.drive * 0.1 + m.light * 0.06) * m.on * gain.opacity * gain.haze,
            );
          });
          // ジャケットそのものは動かさない。動くのは後ろの光と残像だけ。
          if (m.beat && lightSrc && balancedSrc) {
            emit(r, lightSrc, balancedSrc, m, field);
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audio, reduce, sway]);

  return (
    <div ref={rootRef} className="xr-root xe-root">
      <div ref={fieldRef} className="xe-field" aria-hidden="true">
        {[0, 1].map((k) => (
          <img
            key={k}
            ref={(el) => {
              orbRefs.current[k] = el;
            }}
            className="xe-orb"
            alt=""
          />
        ))}
        <img ref={glowRef} className="xe-glow" alt="" />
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
                ref={(el) => {
                  pulseRefs.current[i] = el;
                }}
                className="x-stage"
              >
                <img
                  ref={(el) => {
                    jacketRefs.current[i] = el;
                  }}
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
