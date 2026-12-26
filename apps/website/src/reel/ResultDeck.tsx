import { create, keyframes, props } from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { artworkUrl } from "#/lib/musickit";
import { radius, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { preloadArtworks } from "./artwork-preload";
import type { ReelPost } from "./reel-posts";
import { useReel } from "./ReelContext";
import { useReducedMotion } from "./use-reduced-motion";

/** ジャケットが出始めてから、いちばん大きく見える（着地する）までの時間。CARD_MS の 1/3。 */
const IMPACT_MS = 140;
const CARD_MS = 420;
/**
 * 3 枚を配る間隔。曲の拍には合わせず、決まった長さにする。
 * MusicKit のコンテンツを他のコンテンツと同期させることは、Apple Developer Program License Agreement 3.3.6(D) で禁じられている。
 */
const STEP_MS = 90;
/** 配るジャケットの枚数と、読み込む大きさ（px）。 */
const DECK_SIZE = 3;
const ARTWORK_PX = 400;

/** 着地のあと、リールへ移るまでの間。曲の拍には合わせない。 */
const GAP_MS = 900;

/** ユーザーが別のことを始めていたら、自動ではリールを開かない（入力欄に書き始めた、別のタブへ移ったなど）。 */
function userIsBusy() {
  const el = document.activeElement;
  return (
    document.visibilityState === "hidden" ||
    (el instanceof HTMLElement &&
      (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))
  );
}

/**
 * 似た感想のジャケットを 3 枚、扇に広げて配る。
 * 初めての結果なら、配り終えて一呼吸おいたところで、そのままリールを開く。押してもリールを開く。
 */
export function ResultDeck({ postId, posts }: { postId: string; posts: ReadonlyArray<ReelPost> }) {
  const { state, actions } = useReel();
  const reduce = useReducedMotion();
  const topRef = useRef<HTMLImageElement | null>(null);
  const [autoOpen] = useState(() => !state.visited.has(postId));
  const [landed, setLanded] = useState(false);
  const cards = posts.slice(0, DECK_SIZE);
  const open = () => actions.open({ postId, posts: [...posts], start: 0 }, topRef.current);
  const openIfIdle = useEffectEvent(() => {
    if (!userIsBusy()) {
      open();
    }
  });
  const sessionOpen = state.session !== null;

  // リールのジャケットも、配っているあいだに展開しておく。リールを開く動きの最中に展開させないため。
  useEffect(() => {
    void preloadArtworks(
      posts.map((post) => post.song.artworkUrl),
      ARTWORK_PX,
    );
  }, [posts]);
  // 一度開いたら、閉じたあとにもう一度自動で開かない。
  const opened = state.visited.has(postId);

  useEffect(() => {
    if (!autoOpen || !landed || sessionOpen || opened) {
      return;
    }
    const timer = window.setTimeout(openIfIdle, GAP_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoOpen, landed, opened, sessionOpen]);

  return (
    <button
      type="button"
      onClick={open}
      aria-label={`似た感覚の感想 ${posts.length} 件を、縦スクロールで見る`}
      {...props(styles.deck)}
    >
      {cards.map((post, i) => {
        // 奥のジャケットから配り、いちばん手前（1 件目）が最後に着地する。
        const order = cards.length - 1 - i;
        return (
          <img
            key={post.id}
            ref={
              i === 0
                ? (el) => {
                    topRef.current = el;
                    actions.registerDeck(postId, el);
                  }
                : undefined
            }
            src={artworkUrl(post.song.artworkUrl, ARTWORK_PX)}
            alt=""
            width={400}
            height={400}
            onAnimationEnd={i === 0 ? () => setLanded(true) : undefined}
            {...props(
              styles.card,
              i === 0 ? styles.card0 : i === 1 ? styles.card1 : styles.card2,
              reduce ? styles.fade : null,
              styles.delay(order * STEP_MS),
            )}
          />
        );
      })}
    </button>
  );
}

/**
 * 下から入り、1/3 の位置でいちばん大きくなって着地し、少し縮んで落ち着く。
 * 着地までは一定の速さで入る（linear）。ease-out だと 1/3 の手前で動きが止まって見え、着地が早く感じられる。
 * 速いまま止まる瞬間が、打ち付けた手応えになる。着地のあとは ease-out で落ち着かせる。
 */
const deal0 = keyframes({
  "0%": {
    opacity: 0,
    transform: "translateY(28px) rotate(0deg) scale(0.86)",
    animationTimingFunction: "linear",
  },
  "33%": {
    opacity: 1,
    transform: "rotate(-2deg) scale(1.06)",
    animationTimingFunction: motion.easeOut,
  },
  "100%": { opacity: 1, transform: "rotate(-2deg) scale(1)" },
});
const deal1 = keyframes({
  "0%": {
    opacity: 0,
    transform: "translateY(28px) rotate(0deg) scale(0.86)",
    animationTimingFunction: "linear",
  },
  "33%": {
    opacity: 1,
    transform: "translateX(26px) rotate(9deg) scale(1.06)",
    animationTimingFunction: motion.easeOut,
  },
  "100%": { opacity: 1, transform: "translateX(26px) rotate(9deg) scale(1)" },
});
const deal2 = keyframes({
  "0%": {
    opacity: 0,
    transform: "translateY(28px) rotate(0deg) scale(0.86)",
    animationTimingFunction: "linear",
  },
  "33%": {
    opacity: 1,
    transform: "translateX(-22px) rotate(-12deg) scale(1.06)",
    animationTimingFunction: motion.easeOut,
  },
  "100%": { opacity: 1, transform: "translateX(-22px) rotate(-12deg) scale(1)" },
});

const fadeIn = keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const styles = create({
  deck: {
    position: "relative",
    flexShrink: 0,
    width: 168,
    height: 150,
    padding: 0,
    marginTop: space.px4,
    marginLeft: space.px8,
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    transform: { default: null, ":active": "scale(0.97)" },
    transition: `transform 160ms ${motion.easeOut}`,
  },
  card: {
    position: "absolute",
    // 168×150 の枠の中で、扇に広げた 3 枚がはみ出さない位置。
    top: space.px12,
    left: space.px20,
    width: 124,
    height: 124,
    objectFit: "cover",
    borderRadius: radius.r12,
    cornerShape: "squircle",
    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.12)",
    animationDuration: `${CARD_MS}ms`,
    animationFillMode: "both",
  },
  card0: { zIndex: 3, transform: "rotate(-2deg)", animationName: deal0 },
  card1: { zIndex: 2, transform: "translateX(26px) rotate(9deg)", animationName: deal1 },
  card2: { zIndex: 1, transform: "translateX(-22px) rotate(-12deg)", animationName: deal2 },
  // 動きを減らす設定では、位置を動かさずに薄く出す。着地の時刻は変えない。
  fade: { animationName: fadeIn, animationDuration: `${IMPACT_MS}ms` },
  delay: (ms: number) => ({ animationDelay: `${Math.round(ms)}ms` }),
});
