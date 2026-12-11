import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "./use-reduced-motion";

/** ホイールの量がこれを超えたら、1 枚送る。 */
const WHEEL_THRESHOLD = 24;
/** 慣性のホイールが止んだとみなすまでの時間。 */
const WHEEL_QUIET_MS = 180;
/** 最後の感想で、指をこれより上へ引いてから離したら、先へ送ろうとしたとみなす。 */
const PULL_PAST_END_PX = 72;
/** 短く引いても、これより速く弾いて離したら、先へ送ろうとしたとみなす（px/ms）。 */
const FLICK_PX_PER_MS = 0.5;
/** 弾いたとみなす、引いた距離の下限。指が触れただけの揺れを除く。 */
const FLICK_MIN_PX = 24;

/** スクロールのスナップで、いま画面の中心にあるスライドの番号と、一度見えたスライドを返す。start 番目から見せ始める。 */
export function useActiveSlide(start: number) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(start);
  // 一度見えたスライドは、見えたままにする（離れるときに中身が消えないように）。
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([start]));
  // 最初の描画の前に、start 番目のスライドまで動きなしで送る。画面切り替えが新しい画面を写す前に済ませる。
  useLayoutEffect(() => {
    const root = scrollerRef.current;
    if (root && start > 0) {
      root.scrollTop = start * root.clientHeight;
    }
  }, [start]);
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.target instanceof HTMLElement) {
            const index = Number(entry.target.dataset.index ?? 0);
            setActive(index);
            setSeen((prev) => (prev.has(index) ? prev : new Set([...prev, index])));
          }
        }
      },
      { root, threshold: 0.6 },
    );
    for (const el of root.querySelectorAll("[data-index]")) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);
  return { scrollerRef, active, seen };
}

/**
 * 1 枚ずつ止まる縦スクロールを、ホイールとキーでも 1 枚ずつ送れるようにする。
 * scroll-snap だけだと、トラックパッドの小さなスクロールは半分に届かずに元へ戻ってしまう。
 * 指でのスワイプはブラウザに任せる。
 * 最後の感想に着いてから、改めて先へ送ろうとしたら onPastEnd を呼ぶ。最後の感想へ着いたときの勢いでは呼ばない。
 */
export function usePagedScroll(
  scrollerRef: { current: HTMLDivElement | null },
  onPastEnd: () => void,
) {
  const reduce = useReducedMotion();
  const pastEnd = useEffectEvent(onPastEnd);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) {
      return;
    }
    let locked = false;
    let total = 0;
    let lastWheel = 0;
    let unlockTimer = 0;
    // 最後の感想で触れ始めた指の、始まりと直前の位置。速さは直前の動きから求める。
    let touch: { startY: number; lastY: number; lastT: number; speed: number } | null = null;

    const atLast = () => root.scrollTop >= root.scrollHeight - root.clientHeight - 2;

    const goTo = (step: number, smooth: boolean) => {
      if (step > 0 && atLast()) {
        pastEnd();
        return;
      }
      const page = root.clientHeight;
      const current = Math.round(root.scrollTop / page);
      const max = Math.round(root.scrollHeight / page) - 1;
      const next = Math.min(max, Math.max(0, current + step));
      root.scrollTo({ top: next * page, behavior: smooth && !reduce ? "smooth" : "instant" });
    };

    // 最後の感想をさらに上へ引いて離したら閉じる。触れ始めた時点で最後の感想にいたときだけ。
    // 引いているあいだはブラウザのゴムのような戻りに任せ、閉じるかどうかは指を離したときに決める。
    const onTouchStart = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      touch =
        atLast() && y !== undefined ? { startY: y, lastY: y, lastT: e.timeStamp, speed: 0 } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY;
      if (!touch || y === undefined) {
        return;
      }
      const dt = e.timeStamp - touch.lastT;
      if (dt > 0) {
        touch.speed = (touch.lastY - y) / dt;
      }
      touch.lastY = y;
      touch.lastT = e.timeStamp;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!touch) {
        return;
      }
      const pulled = touch.startY - touch.lastY;
      // 最後に動いてから時間が経っていれば、弾いたのではなく止めてから離した。
      const flicked =
        e.timeStamp - touch.lastT < 100 && touch.speed > FLICK_PX_PER_MS && pulled > FLICK_MIN_PX;
      touch = null;
      if (pulled > PULL_PAST_END_PX || flicked) {
        pastEnd();
      }
    };

    // 送り終わり、さらに慣性のホイールが止むまで、次の送りを受け付けない。
    const unlockWhenQuiet = () => {
      window.clearTimeout(unlockTimer);
      const check = () => {
        if (performance.now() - lastWheel >= WHEEL_QUIET_MS) {
          locked = false;
          total = 0;
        } else {
          unlockTimer = window.setTimeout(check, 50);
        }
      };
      check();
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) {
        return;
      }
      e.preventDefault();
      lastWheel = performance.now();
      if (locked) {
        return;
      }
      total += e.deltaY;
      if (Math.abs(total) < WHEEL_THRESHOLD) {
        return;
      }
      locked = true;
      goTo(total > 0 ? 1 : -1, true);
      total = 0;
      // scrollend が来ない環境のために、時間でも外す。
      unlockTimer = window.setTimeout(unlockWhenQuiet, 650);
    };

    const onScrollEnd = () => {
      if (locked) {
        unlockWhenQuiet();
      }
    };

    // キーボードの操作は回数が多いので、動きを付けずにすぐ送る。
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)
      ) {
        return;
      }
      const down =
        e.key === "ArrowDown" ||
        e.key === "PageDown" ||
        e.key === "j" ||
        (e.key === " " && !e.shiftKey);
      const up =
        e.key === "ArrowUp" || e.key === "PageUp" || e.key === "k" || (e.key === " " && e.shiftKey);
      if (down || up) {
        e.preventDefault();
        goTo(down ? 1 : -1, false);
      }
    };

    root.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("scrollend", onScrollEnd);
    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: true });
    root.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(unlockTimer);
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("scrollend", onScrollEnd);
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("keydown", onKey);
    };
  }, [scrollerRef, reduce]);
}
