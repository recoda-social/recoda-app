import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** スクロールのスナップで、いま画面の中心にあるスライドの番号を返す。start 番目のスライドから見せ始める。 */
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
  const scrollToTop = () => scrollerRef.current?.scrollTo({ top: 0 });
  return { scrollerRef, active, seen, scrollToTop };
}
