import { flushSync } from "react-dom";
import { motion } from "#/motion.stylex";

/** 画面の入れ替えで、チャットのジャケットとリールのジャケットをつなぐ名前。 */
const HERO = "reel-hero";
const OPEN_MS = 500;
const CLOSE_MS = 360;

/**
 * 内側は不透明で、外側へ ease-in-out で透明になる円のマスク。clip-path の円は縁がくっきりして安っぽく見えるので使わない。
 * 75% から 100% までを 15 段に刻む。
 */
const SOFT_CIRCLE = `radial-gradient(closest-side, #000 75%, ${Array.from(
  { length: 15 },
  (_, i) => {
    const t = (i + 1) / 15;
    const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    return `rgba(0, 0, 0, ${(1 - eased).toFixed(3)}) ${(75 + 25 * t).toFixed(1)}%`;
  },
).join(", ")})`;

type Circle = { x: number; y: number; r: number };

function circleAround(rect: DOMRect | null): Circle {
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  return { x, y, r };
}

/** 円のマスクの大きさと位置。大きさと位置を同じ割合で動かすので、円の中心は x, y に留まる。 */
function maskFrame({ x, y, r }: Circle, open: boolean): Keyframe {
  const size = open ? r * 2.8 : 0;
  const position = `${x - size / 2}px ${y - size / 2}px`;
  return {
    maskImage: SOFT_CIRCLE,
    webkitMaskImage: SOFT_CIRCLE,
    maskRepeat: "no-repeat",
    webkitMaskRepeat: "no-repeat",
    maskSize: `${size}px ${size}px`,
    webkitMaskSize: `${size}px ${size}px`,
    maskPosition: position,
    webkitMaskPosition: position,
  };
}

const ROOT_OLD = "::view-transition-old(root)";
const ROOT_NEW = "::view-transition-new(root)";

/** ブラウザが付ける画面全体のクロスフェードを止め、ジャケットの移動の長さと速さを揃える。 */
function retimeDefaults(duration: number) {
  for (const animation of document.documentElement.getAnimations({ subtree: true })) {
    const effect = animation.effect;
    if (!(effect instanceof KeyframeEffect) || !effect.pseudoElement) {
      continue;
    }
    if (effect.pseudoElement === ROOT_OLD || effect.pseudoElement === ROOT_NEW) {
      animation.cancel();
    } else if (effect.pseudoElement.includes(HERO)) {
      effect.updateTiming({ duration, easing: motion.easeDrawer });
    }
  }
}

/**
 * チャットとリールを、ジャケットから広がる円で入れ替える（View Transitions）。
 * from は入れ替える前の画面にあるジャケット、to は入れ替えたあとの画面にあるジャケットを返す。
 * to は新しい画面を描いたあとに呼ぶ。2 つのジャケットに同じ名前を付け、ブラウザに位置と大きさをつながせる。
 * 動きを減らす設定のときや、View Transitions がないブラウザでは、動きを付けずに入れ替える。
 */
export function swapScreens({
  kind,
  from,
  to,
  update,
  animate,
}: {
  kind: "open" | "close";
  from: HTMLElement | null;
  to: () => HTMLElement | null;
  update: () => void;
  animate: boolean;
}) {
  if (!animate || typeof document.startViewTransition !== "function") {
    flushSync(update);
    return;
  }
  const origin = circleAround((kind === "open" ? from : null)?.getBoundingClientRect() ?? null);
  if (from) {
    from.style.viewTransitionName = HERO;
  }
  let target: HTMLElement | null = null;
  const transition = document.startViewTransition(() => {
    flushSync(update);
    if (from) {
      from.style.viewTransitionName = "";
    }
    target = to();
    if (target) {
      target.style.viewTransitionName = HERO;
      if (kind === "close") {
        Object.assign(origin, circleAround(target.getBoundingClientRect()));
      }
    }
  });
  const html = document.documentElement;
  void transition.ready.then(() => {
    const duration = kind === "open" ? OPEN_MS : CLOSE_MS;
    retimeDefaults(duration);
    const timing: KeyframeAnimationOptions = { duration, easing: motion.easeDrawer, fill: "both" };
    // 開く：新しい画面（リール）を円で広げ、奥のチャットはぼかして暗くする。閉じる：その逆で、閉じるほうを速くする。
    const reveal = [maskFrame(origin, false), maskFrame(origin, true)];
    const recede = [
      { opacity: 1, filter: "blur(0px)" },
      { opacity: 0.35, filter: "blur(6px)" },
    ];
    if (kind === "open") {
      html.animate(reveal, { ...timing, pseudoElement: ROOT_NEW });
      html.animate(recede, { ...timing, pseudoElement: ROOT_OLD });
    } else {
      // 閉じるときは、縮んでいくリール（古い画面）を、戻った先のチャットより手前に置く。
      const collapse = [...reveal].reverse().map((frame) => ({ ...frame, zIndex: 1 }));
      html.animate(collapse, { ...timing, pseudoElement: ROOT_OLD });
      html.animate([...recede].reverse(), { ...timing, pseudoElement: ROOT_NEW });
    }
  });
  void transition.finished.then(() => {
    if (target) {
      target.style.viewTransitionName = "";
    }
  });
}
