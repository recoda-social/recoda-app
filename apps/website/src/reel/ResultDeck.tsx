import { create, keyframes, props } from "@stylexjs/stylex";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { artworkUrl } from "#/lib/musickit";
import { motion } from "#/motion.stylex";
import { preloadArtworks } from "./artwork-preload";
import type { ReelAudio } from "./reel-audio";
import type { ReelPost } from "./reel-posts";
import { useReel } from "./ReelContext";
import { useReducedMotion } from "./use-reduced-motion";

/**
 * ジャケットが出始めてから、いちばん大きく見える（拍に当てる）までの時間。CARD_MS の 1/3。
 * 拍の瞬間に「着地」が見えるよう、この長さだけ早く出し始める。
 */
const IMPACT_MS = 140;
const CARD_MS = 420;
/** 3 枚を配る間隔の上限。拍の 1/4（16 分音符）にするが、遅い曲でも間延びしないようにする。 */
const MAX_STEP_MS = 110;
/** 拍が分からないときの、配る間隔。 */
const FALLBACK_STEP_MS = 70;
/** 届いてから、ジャケットを出すまで待ってよい長さ。これより先の拍は待たない。 */
const MAX_WAIT_MS = 2600;
/** 拍の位置を求め終えていないとき、待ってよい長さ。 */
const PATIENCE_MS = 900;
/** ジャケットの展開を待ってよい長さ。読み込みが遅いときは待たずに出す。 */
const DECODE_WAIT_MS = 700;
/** 配るジャケットの枚数と、読み込む大きさ（px）。 */
const DECK_SIZE = 3;
const ARTWORK_PX = 400;

/**
 * 似た感想が届いたら、投稿した曲の目立つ拍（盛り上がり・強い拍）でジャケットを出す。
 * 曲が流れていないとき、拍が分からないとき、一度リールを開いた結果では、すぐに出す。
 * 戻り値は、出したあとのジャケットを配る間隔（ms）。まだ出さないあいだは null。
 */
export function useMusicalReveal(
  postId: string,
  ready: boolean,
  artworks: ReadonlyArray<string>,
): number | null {
  const { state, meta } = useReel();
  const known = state.visited.has(postId);
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (!ready || known || step !== null) {
      return;
    }
    let alive = true;
    let timer = 0;
    // 3 枚目のジャケットが拍に着地するよう、2 間隔と着地までの時間だけ早く出し始める。
    const lead = 2 * MAX_STEP_MS + IMPACT_MS;
    // 先にジャケットを展開しておく。配っている最中に展開すると、そのフレームが止まるため。
    const decoding = Promise.race([
      preloadArtworks(artworks.slice(0, DECK_SIZE), ARTWORK_PX),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, DECODE_WAIT_MS);
      }),
    ]);
    void decoding
      .then(() =>
        meta.audio.untilMoment({
          minMs: lead + 60,
          maxMs: MAX_WAIT_MS,
          patienceMs: PATIENCE_MS,
          downbeatOnly: false,
        }),
      )
      .then((moment) => {
        if (!alive) {
          return;
        }
        const next = moment ? Math.min(MAX_STEP_MS, moment.beatMs / 4) : FALLBACK_STEP_MS;
        const delay = moment ? moment.delayMs - (2 * next + IMPACT_MS) : 0;
        timer = window.setTimeout(() => setStep(next), Math.max(0, delay));
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [artworks, known, meta.audio, ready, step]);

  if (!ready) {
    return null;
  }
  return known ? FALLBACK_STEP_MS : step;
}

/** 着地のあと、リールへ移るまでの間。次の小節の頭に合わせる。拍が分からなければ FALLBACK_GAP_MS 待つ。 */
const MIN_GAP_MS = 450;
const MAX_GAP_MS = 1900;
const FALLBACK_GAP_MS = 900;
/**
 * リールを開くと決めてから、画面が切り替わり始めるまでにかかる時間（画面の写し取りと描画）。
 * この長さだけ早く開き始め、切り替わりの始まりを拍に合わせる。
 */
const SWAP_LEAD_MS = 150;

/** 着地のあと、リールへ移る時刻を音に合わせて決める。小節の頭がなければ、目立つ拍に合わせる。 */
async function gapAfterLanding(audio: ReelAudio) {
  const range = { minMs: MIN_GAP_MS, maxMs: MAX_GAP_MS, patienceMs: 0 };
  const downbeat = await audio.untilMoment({ ...range, downbeatOnly: true });
  const moment = downbeat ?? (await audio.untilMoment({ ...range, downbeatOnly: false }));
  return moment ? Math.max(0, moment.delayMs - SWAP_LEAD_MS) : FALLBACK_GAP_MS;
}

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
 * 似た感想のジャケットを 3 枚、扇に広げて配る。3 枚目の着地が、投稿した曲の目立つ拍に重なる。
 * 初めての結果なら、配り終えて一呼吸おいたところで、そのままリールを開く。押してもリールを開く。
 */
export function ResultDeck({
  postId,
  posts,
  step,
}: {
  postId: string;
  posts: ReadonlyArray<ReelPost>;
  step: number;
}) {
  const { state, actions, meta } = useReel();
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
    let alive = true;
    let timer = 0;
    void gapAfterLanding(meta.audio).then((gap) => {
      if (!alive) {
        return;
      }
      timer = window.setTimeout(openIfIdle, gap);
    });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [autoOpen, landed, meta.audio, opened, sessionOpen]);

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
              styles.delay(order * step),
            )}
          />
        );
      })}
    </button>
  );
}

/**
 * 下から入り、拍の瞬間（1/3 の位置）でいちばん大きくなって着地し、少し縮んで落ち着く。
 * 着地までは一定の速さで入る（linear）。ease-out だと 1/3 の手前で動きが止まって見え、着地が拍より早く感じられる。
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
    marginTop: 4,
    marginLeft: 6,
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    transform: { default: null, ":active": "scale(0.97)" },
    transition: `transform 160ms ${motion.easeOut}`,
  },
  card: {
    position: "absolute",
    top: 10,
    left: 20,
    width: 124,
    height: 124,
    objectFit: "cover",
    borderRadius: 12,
    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.12)",
    animationDuration: `${CARD_MS}ms`,
    animationFillMode: "both",
  },
  card0: { zIndex: 3, transform: "rotate(-2deg)", animationName: deal0 },
  card1: { zIndex: 2, transform: "translateX(26px) rotate(9deg)", animationName: deal1 },
  card2: { zIndex: 1, transform: "translateX(-22px) rotate(-12deg)", animationName: deal2 },
  // 動きを減らす設定では、位置を動かさずに薄く出す。着地の時刻（拍）は変えない。
  fade: { animationName: fadeIn, animationDuration: `${IMPACT_MS}ms` },
  delay: (ms: number) => ({ animationDelay: `${Math.round(ms)}ms` }),
});
