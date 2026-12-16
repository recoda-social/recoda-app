import { create, props as stylexProps } from "@stylexjs/stylex";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect } from "react";
import type { ReactNode, RefObject } from "react";
import type { PostView } from "#/lib/posts";

const ESTIMATED_CARD_HEIGHT = 468;
const FEED_PAD_TOP = 72;
const FEED_PAD_BOTTOM = 120;

/**
 * `@tanstack/react-virtual` の `useVirtualizer()` だけを隔離した薄い仮想スクロールコンポーネント。
 * `useVirtualizer()` は React Compiler 非互換 API のため、このコンポーネントだけ `"use no memo"` で
 * 最適化から外し、親の DiscoverScreen や各カード本体は React Compiler の最適化を維持する。
 */
export function BlindCdVirtualFeed({
  scrollerRef,
  posts,
  hasMore,
  onNeedMore,
  renderCard,
  footer,
}: {
  scrollerRef: RefObject<HTMLDivElement | null>;
  posts: ReadonlyArray<PostView>;
  hasMore: boolean;
  onNeedMore: () => void;
  renderCard: (post: PostView) => ReactNode;
  footer: ReactNode;
}) {
  "use no memo";

  // oxlint-disable-next-line react/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: posts.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: () => ESTIMATED_CARD_HEIGHT,
    overscan: 5,
    paddingStart: FEED_PAD_TOP,
    paddingEnd: FEED_PAD_BOTTOM,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const lastVisibleIndex = virtualItems.at(-1)?.index ?? 0;

  useEffect(() => {
    if (posts.length > 0 && lastVisibleIndex >= posts.length - 6 && hasMore) {
      onNeedMore();
    }
  }, [lastVisibleIndex, posts.length, hasMore, onNeedMore]);

  // スクロール中も途切れない passive touch リスナーで、指の下にあるカードを 0 再描画で 3D チルトさせる
  useEffect(() => {
    const root = scrollerRef.current;
    if (!root) {
      return;
    }
    let activeImg: HTMLElement | null = null;
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;

    const REST_TRANSFORM = "perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)";
    const RELEASE_TRANSITION = "transform 480ms cubic-bezier(0.16, 1, 0.3, 1)";

    const clearTilt = () => {
      if (activeImg) {
        activeImg.style.transition = RELEASE_TRANSITION;
        activeImg.style.transform = REST_TRANSFORM;
        activeImg = null;
      }
    };

    const applyAtPoint = () => {
      rafId = 0;
      const imgs = root.querySelectorAll<HTMLElement>("[data-blind-card-img]");
      let hit: HTMLElement | null = null;
      let hitRect: DOMRect | null = null;
      for (const img of imgs) {
        const rect = img.getBoundingClientRect();
        if (
          lastX >= rect.left &&
          lastX <= rect.right &&
          lastY >= rect.top &&
          lastY <= rect.bottom
        ) {
          hit = img;
          hitRect = rect;
          break;
        }
      }
      if (activeImg && activeImg !== hit) {
        activeImg.style.transition = RELEASE_TRANSITION;
        activeImg.style.transform = REST_TRANSFORM;
      }
      activeImg = hit;
      if (hit && hitRect) {
        const nx = Math.max(-1, Math.min(1, ((lastX - hitRect.left) / hitRect.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((lastY - hitRect.top) / hitRect.height) * 2 - 1));
        const rx = -ny * 9;
        const ry = nx * 11;
        hit.style.transition = "transform 110ms cubic-bezier(0.22, 1, 0.36, 1)";
        hit.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(1.015)`;
      }
    };

    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) {
        return;
      }
      lastX = t.clientX;
      lastY = t.clientY;
      if (!rafId) {
        rafId = window.requestAnimationFrame(applyAtPoint);
      }
    };

    const onTouchEnd = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      clearTilt();
    };

    root.addEventListener("touchstart", onTouch, { passive: true });
    root.addEventListener("touchmove", onTouch, { passive: true });
    root.addEventListener("touchend", onTouchEnd, { passive: true });
    root.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      clearTilt();
      root.removeEventListener("touchstart", onTouch);
      root.removeEventListener("touchmove", onTouch);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [scrollerRef]);

  return (
    <div ref={scrollerRef} {...stylexProps(styles.scroller)}>
      <div {...stylexProps(styles.virtualCanvas(rowVirtualizer.getTotalSize()))}>
        {virtualItems.map((virtualRow) => {
          const post = posts[virtualRow.index];
          if (!post) {
            return null;
          }
          return (
            <div
              key={post.id}
              {...stylexProps(styles.virtualRow(virtualRow.start, virtualRow.size))}
            >
              {renderCard(post)}
            </div>
          );
        })}
      </div>
      {footer}
    </div>
  );
}

const styles = create({
  scroller: {
    position: "relative",
    width: "100%",
    height: "100%",
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    touchAction: "pan-y pinch-zoom",
    scrollbarWidth: "none",
  },
  virtualCanvas: (totalHeight: number) => ({
    position: "relative",
    width: "100%",
    height: totalHeight,
  }),
  virtualRow: (top: number, height: number) => ({
    position: "absolute",
    top: 0,
    left: 0,
    display: "flex",
    justifyContent: "center",
    width: "100%",
    height,
    transform: `translate3d(0, ${top}px, 0)`,
  }),
});
