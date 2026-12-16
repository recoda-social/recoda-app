import { create, props as stylexProps } from "@stylexjs/stylex";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect } from "react";
import type { ReactNode, RefObject } from "react";
import type { PostView } from "#/lib/posts";

const ESTIMATED_CARD_HEIGHT = 432;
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
    overscan: 3,
    paddingStart: FEED_PAD_TOP,
    paddingEnd: FEED_PAD_BOTTOM,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const lastVisibleIndex = virtualItems.at(-1)?.index ?? 0;

  useEffect(() => {
    if (posts.length > 0 && lastVisibleIndex >= posts.length - 3 && hasMore) {
      onNeedMore();
    }
  }, [lastVisibleIndex, posts.length, hasMore, onNeedMore]);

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
