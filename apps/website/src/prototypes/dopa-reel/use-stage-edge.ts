import { useLayoutEffect } from "react";
import type { RefObject } from "react";

/**
 * いま見ているスライドの舞台（.x-stage）の下端と中心を測り、root の --xedge と --xcenter に入れる。
 * 舞台は文字が占めた残りの高さをすべて使うので、端末の縦の長さと感想の長さで下端が変わる。
 * 色の層は --xedge で消しきるので、文字の後ろに色が入らない。
 */
export function useStageEdge(
  rootRef: RefObject<HTMLDivElement | null>,
  scrollerRef: RefObject<HTMLDivElement | null>,
  active: number,
) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const scroller = scrollerRef.current;
    if (!root || !scroller) {
      return;
    }
    const measure = () => {
      const slide = scroller.querySelector(`[data-index="${active}"]`);
      const stage = slide?.querySelector(".x-stage");
      if (!(slide instanceof HTMLElement) || !(stage instanceof HTMLElement)) {
        return;
      }
      const s = stage.getBoundingClientRect();
      const top = slide.getBoundingClientRect().top;
      root.style.setProperty("--xedge", `${Math.round(s.bottom - top)}px`);
      root.style.setProperty("--xcenter", `${Math.round((s.top + s.bottom) / 2 - top)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [rootRef, scrollerRef, active]);
}
