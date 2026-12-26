import { create, props as stylexProps } from "@stylexjs/stylex";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { PostView } from "#/lib/posts";
import { requestDeviceTiltPermission } from "./blind-cd-device-tilt";
import { getCachedBlindCdSnapshot, renderBlindCdSnapshot } from "./blind-cd-snapshot";
import { useDiscover } from "./DiscoverContext";

const ESTIMATED_CARD_HEIGHT = 468;
const FEED_PAD_TOP = 72;
const FEED_PAD_BOTTOM = 120;

/**
 * 連続スクロール一覧の 1 枚。
 * 単一の共有 WebGL コンテキストで生成した 3D スナップショット画像をキャッシュ表示するため、
 * スクロール中の WebGL コンテキスト生成・破棄がなく 120fps で滑らかに動く。
 */
function BlindCdFeedCard({ post }: { post: PostView }) {
  const { selectPost } = useDiscover().actions;
  const [src, setSrc] = useState<string | null>(() => getCachedBlindCdSnapshot(post.id));
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void renderBlindCdSnapshot(post).then((url) => {
      if (!cancelled && url) {
        setSrc(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [post]);

  const applyMouseTilt = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== "mouse") {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setTilt({
      rx: Math.max(-1, Math.min(1, -ny)) * 8,
      ry: Math.max(-1, Math.min(1, nx)) * 10,
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0 });
  };

  const handleClick = () => {
    // 開いた 3D ステージで端末の傾きを使えるよう、このタップの中で許可を求めておく
    requestDeviceTiltPermission();
    resetTilt();
    const rect = imgRef.current?.getBoundingClientRect() ?? null;
    selectPost({
      post,
      originRect: rect
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null,
      snapshotUrl: src,
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      onPointerMove={applyMouseTilt}
      onPointerLeave={resetTilt}
      aria-label="タップしてこのブラインド CD を中央に表示"
      {...stylexProps(styles.feedCardButton)}
    >
      {src ? (
        <img
          ref={imgRef}
          data-blind-card-img=""
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          {...stylexProps(
            styles.feedCardImg,
            tilt.rx !== 0 || tilt.ry !== 0 ? styles.feedCardImgTilted(tilt.rx, tilt.ry) : null,
          )}
        />
      ) : null}
    </button>
  );
}

/**
 * `@tanstack/react-virtual` の `useVirtualizer()` だけを隔離した仮想スクロールコンポーネント。
 * `useVirtualizer()` は React Compiler 非互換 API のため、このコンポーネントだけ `"use no memo"` で
 * 最適化から外し、親の DiscoverScreen や各カード本体は React Compiler の最適化を維持する。
 */
export function BlindCdVirtualFeed({ children }: { children?: ReactNode }) {
  "use no memo";

  const { posts, hasMore } = useDiscover().state;
  const { loadMore } = useDiscover().actions;
  const { scrollerRef } = useDiscover().meta;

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
      loadMore();
    }
  }, [lastVisibleIndex, posts.length, hasMore, loadMore]);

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
              <BlindCdFeedCard post={post} />
            </div>
          );
        })}
      </div>
      {children}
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
  feedCardButton: {
    WebkitTapHighlightColor: "transparent",
    display: "grid",
    placeItems: "center",
    width: "min(100%, 480px)",
    height: "100%",
    padding: 0,
    touchAction: "pan-y",
    cursor: "pointer",
    outline: "none",
    backgroundColor: "transparent",
    borderStyle: "none",
  },
  feedCardImg: {
    width: "min(98vw, 460px)",
    height: "min(98vw, 460px)",
    pointerEvents: "none",
    userSelect: "none",
    objectFit: "contain",
    transform: "perspective(900px) rotateX(0deg) rotateY(0deg) scale(1)",
    transition: "transform 480ms cubic-bezier(0.16, 1, 0.3, 1)",
    willChange: "transform",
  },
  feedCardImgTilted: (rx: number, ry: number) => ({
    transform: `perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) scale(1.015)`,
    transition: "transform 110ms cubic-bezier(0.22, 1, 0.36, 1)",
  }),
});
