import { useEffect } from "react";
import type { RefObject } from "react";
import { useReducedMotion } from "./use-reduced-motion";

/** ホイールの量がこれを超えたら、1 枚送る。 */
const WHEEL_THRESHOLD = 24;
/** 慣性のホイールが止んだとみなすまでの時間。 */
const WHEEL_QUIET_MS = 180;

/**
 * 1 枚ずつ止まる縦スクロールを、ホイールとキーでも 1 枚ずつ送れるようにする。
 * scroll-snap だけだと、トラックパッドの小さなスクロールは半分に届かずに元へ戻ってしまう。
 * 指でのスワイプはブラウザに任せる。
 */
export function usePagedScroll(scrollerRef: RefObject<HTMLDivElement | null>) {
  const reduce = useReducedMotion();

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) {
      return;
    }
    let locked = false;
    let total = 0;
    let lastWheel = 0;
    let unlockTimer = 0;

    const goTo = (step: number, smooth: boolean) => {
      const page = root.clientHeight;
      const current = Math.round(root.scrollTop / page);
      const max = Math.round(root.scrollHeight / page) - 1;
      const next = Math.min(max, Math.max(0, current + step));
      root.scrollTo({ top: next * page, behavior: smooth && !reduce ? "smooth" : "instant" });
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
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(unlockTimer);
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("scrollend", onScrollEnd);
      document.removeEventListener("keydown", onKey);
    };
  }, [scrollerRef, reduce]);
}
