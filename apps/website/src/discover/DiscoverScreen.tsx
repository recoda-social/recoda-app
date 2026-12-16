import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "#/auth/AuthContext";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { usePreviewPlayer } from "#/songs/preview-player";
import { getCachedBlindCdSnapshot, renderBlindCdSnapshot } from "./blind-cd-snapshot";
import { BlindCdStage } from "./BlindCdStage";
import { useBlindFeed } from "./use-blind-feed";

const SWIPE_CLOSE_PX = 52;
const SWIPE_FLICK_MIN_PX = 24;
const SWIPE_FLICK_SPEED = 0.45;
const WHEEL_CLOSE_PX = 44;
const CARD_ROW_HEIGHT = 432;
const FEED_PAD_TOP = 72;
const FEED_PAD_BOTTOM = 120;
const OVERSCAN_ROWS = 3;

function useVirtualWindow(scrollerRef: { current: HTMLDivElement | null }, itemCount: number) {
  const [viewport, setViewport] = useState({ scrollTop: 0, height: 900 });

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) {
      return;
    }
    let rafId = 0;
    const sync = () => {
      rafId = 0;
      setViewport((prev) => {
        const nextTop = el.scrollTop;
        const nextH = el.clientHeight || 900;
        if (Math.abs(prev.scrollTop - nextTop) < 40 && prev.height === nextH) {
          return prev;
        }
        return { scrollTop: nextTop, height: nextH };
      });
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(sync);
      }
    };
    sync();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [scrollerRef, itemCount]);

  const startIndex = Math.max(
    0,
    Math.floor((viewport.scrollTop - FEED_PAD_TOP) / CARD_ROW_HEIGHT) - OVERSCAN_ROWS,
  );
  const endIndex = Math.min(
    itemCount - 1,
    Math.ceil((viewport.scrollTop + viewport.height - FEED_PAD_TOP) / CARD_ROW_HEIGHT) +
      OVERSCAN_ROWS,
  );
  const totalHeight = FEED_PAD_TOP + itemCount * CARD_ROW_HEIGHT + FEED_PAD_BOTTOM;

  return { startIndex, endIndex, totalHeight };
}

function DiscoverChrome({ backLabel, onShuffle }: { backLabel: string; onShuffle: () => void }) {
  return (
    <header {...stylexProps(styles.chrome)}>
      <Link to="/" aria-label={backLabel} {...stylexProps(styles.roundButton)}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M15 6l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </Link>

      <div {...stylexProps(styles.chromeCenter)}>
        <span {...stylexProps(styles.brandPill)}>BLIND CD</span>
      </div>

      <button
        type="button"
        onClick={onShuffle}
        aria-label="別のブラインド CD をシャッフルする"
        {...stylexProps(styles.roundButton)}
      >
        <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M4 12a8 8 0 0 1 13.66-5.66L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.66 5.66L4 15.5M4 20v-4.5h4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </header>
  );
}

type FocusTarget = {
  post: PostView;
  originRect: { left: number; top: number; width: number; height: number } | null;
  snapshotUrl: string | null;
};

/**
 * 連続スクロール一覧の 1 枚。
 * 単一の共有 WebGL コンテキストで生成した 3D スナップショット画像をキャッシュ表示するため、
 * スクロール中の WebGL コンテキスト生成・破棄がなく 120fps で滑らかに動く。
 */
function BlindCdFeedCard({
  post,
  onSelect,
}: {
  post: PostView;
  onSelect: (target: FocusTarget) => void;
}) {
  const [src, setSrc] = useState<string | null>(() => getCachedBlindCdSnapshot(post.id));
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

  const handleClick = () => {
    const rect = imgRef.current?.getBoundingClientRect() ?? null;
    onSelect({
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
      aria-label="タップしてこのブラインド CD を中央に表示"
      {...stylexProps(styles.feedCardButton)}
    >
      {src ? (
        <img
          ref={imgRef}
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          {...stylexProps(styles.feedCardImg)}
        />
      ) : null}
    </button>
  );
}

function computeInitialFlipTransform(
  originRect: FocusTarget["originRect"],
): { dx: number; dy: number; scale: number } | null {
  if (!originRect || typeof window === "undefined") {
    return null;
  }
  const targetSize = Math.min(window.innerWidth * 0.92, 410);
  const targetCx = window.innerWidth / 2;
  const targetCy = window.innerHeight / 2 + 12;
  const originCx = originRect.left + originRect.width / 2;
  const originCy = originRect.top + originRect.height / 2;
  return {
    dx: originCx - targetCx,
    dy: originCy - targetCy,
    scale: Math.max(0.5, Math.min(1.4, originRect.width / Math.max(1, targetSize))),
  };
}

/**
 * タップした 1 枚だけを画面中央にフォーカスするオーバーレイ。
 * - タップ元の位置から中央へ滑らかにトランジションし、実時間 3D へシームレスに引き継ぐ
 * - フォーカス直後はまだ封印（sealed）状態
 * - もう一度タップ、またはシールを上へドラッグして剥がすと開封＆再生
 * - スワイプ／スクロールで一覧へ戻る
 */
function FocusedCdOverlay({
  target,
  unsealed,
  playing,
  onUnseal,
  onTogglePlay,
  onClose,
}: {
  target: FocusTarget;
  unsealed: boolean;
  playing: boolean;
  onUnseal: () => void;
  onTogglePlay: () => void;
  onClose: () => void;
}) {
  const { post, originRect, snapshotUrl } = target;
  const [entered, setEntered] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [initialFlip] = useState(() => computeInitialFlipTransform(originRect));
  const peelingRef = useRef(false);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    lastY: number;
    lastT: number;
    speed: number;
    vertical: boolean;
  } | null>(null);
  const wheelTotalRef = useRef(0);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (peelingRef.current) {
      return;
    }
    const t = e.touches[0];
    if (!t) {
      return;
    }
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastY: t.clientY,
      lastT: e.timeStamp,
      speed: 0,
      vertical: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (peelingRef.current) {
      touchRef.current = null;
      setDragY(0);
      return;
    }
    const t = e.touches[0];
    const state = touchRef.current;
    if (!t || !state) {
      return;
    }
    const dx = t.clientX - state.startX;
    const dy = t.clientY - state.startY;
    if (!state.vertical && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.15) {
      state.vertical = true;
    }
    const dt = e.timeStamp - state.lastT;
    if (dt > 0) {
      state.speed = Math.abs(t.clientY - state.lastY) / dt;
    }
    state.lastY = t.clientY;
    state.lastT = e.timeStamp;
    if (state.vertical) {
      setDragY(dy * 0.42);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = touchRef.current;
    touchRef.current = null;
    if (peelingRef.current || !state || !state.vertical) {
      setDragY(0);
      return;
    }
    const totalDy = Math.abs(state.lastY - state.startY);
    const isFlick =
      e.timeStamp - state.lastT < 100 &&
      state.speed >= SWIPE_FLICK_SPEED &&
      totalDy >= SWIPE_FLICK_MIN_PX;
    if (totalDy >= SWIPE_CLOSE_PX || isFlick) {
      onClose();
      return;
    }
    setDragY(0);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (peelingRef.current || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) {
      return;
    }
    wheelTotalRef.current += Math.abs(e.deltaY);
    if (wheelTotalRef.current >= WHEEL_CLOSE_PX) {
      wheelTotalRef.current = 0;
      onClose();
    }
  };

  const handleStageReady = useCallback(() => {
    setStageReady(true);
  }, []);

  const dragOpacity = Math.max(0.45, 1 - Math.abs(dragY) / 260);
  const showGhost = Boolean(snapshotUrl) && !unsealed && (!stageReady || !entered);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={unsealed ? "ブラインド CD を開封" : "ブラインド CD をフォーカス中"}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        touchRef.current = null;
        setDragY(0);
      }}
      onWheel={handleWheel}
      {...stylexProps(
        styles.focusOverlay,
        entered ? styles.focusOverlayVisible : styles.focusOverlayEntering,
        dragY === 0 ? styles.focusOverlaySettled : styles.focusOverlayDrag(dragY, dragOpacity),
      )}
    >
      <header {...stylexProps(styles.chrome)}>
        <button
          type="button"
          onClick={onClose}
          aria-label="一覧に戻る"
          {...stylexProps(styles.roundButton)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 6l12 12M18 6L6 18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <div {...stylexProps(styles.chromeCenter)}>
          <span {...stylexProps(styles.brandPill)}>{unsealed ? "NOW PLAYING" : "SEALED"}</span>
        </div>

        <span />
      </header>

      <div {...stylexProps(styles.focusStage)}>
        {snapshotUrl ? (
          <img
            src={snapshotUrl}
            alt=""
            aria-hidden="true"
            {...stylexProps(
              styles.focusGhost,
              !entered && initialFlip
                ? styles.focusGhostFrom(initialFlip.dx, initialFlip.dy, initialFlip.scale)
                : styles.focusGhostCenter,
              !showGhost && styles.focusGhostHidden,
            )}
          />
        ) : null}

        <div {...stylexProps(styles.focusStageInner, entered && styles.focusStageInnerVisible)}>
          <BlindCdStage
            post={post}
            mode="focused"
            mounted={true}
            unsealed={unsealed}
            playing={playing}
            onTap={unsealed ? onTogglePlay : onUnseal}
            onReady={handleStageReady}
            onPeelComplete={onUnseal}
            onPeelingChange={(peeling) => {
              peelingRef.current = peeling;
            }}
          />
        </div>
      </div>

      {!unsealed ? (
        <p aria-hidden="true" {...stylexProps(styles.peelHint)}>
          シールを上にドラッグ、またはタップで開封
        </p>
      ) : null}
    </div>
  );
}

/**
 * ブラインド CD 発見画面（/discover）。
 * - 一覧は @tanstack/react-virtual + 単一 WebGL スナップショットキャッシュで滑らかに連続スクロール
 * - タップするとその 1 枚だけを中央にフォーカスし、実時間 3D（シール剥がし・開封・再生）へ切り替える
 */
export function DiscoverScreen() {
  const { state: authState } = useAuth();
  const { posts, songsById, isLoading, isFetchingMore, hasMore, errorMessage, loadMore, reload } =
    useBlindFeed();

  const player = usePreviewPlayer();
  const { toggle, close: closePlayer } = player.actions;
  const activePlayingId = player.state.playingId;
  const playerStatus = player.state.status;

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [focusedTarget, setFocusedTarget] = useState<FocusTarget | null>(null);
  const [focusedUnsealed, setFocusedUnsealed] = useState(false);
  const [pendingPlaySongId, setPendingPlaySongId] = useState<string | null>(null);
  const playedPendingRef = useRef<string | null>(null);

  const { startIndex, endIndex, totalHeight } = useVirtualWindow(scrollerRef, posts.length);

  useEffect(() => () => closePlayer(), [closePlayer]);

  useEffect(() => {
    if (posts.length > 0 && endIndex >= posts.length - 3 && hasMore) {
      loadMore();
    }
  }, [endIndex, posts.length, hasMore, loadMore]);

  useEffect(() => {
    if (!pendingPlaySongId || playedPendingRef.current === pendingPlaySongId) {
      return;
    }
    const catalogSong = songsById.get(pendingPlaySongId);
    if (catalogSong) {
      playedPendingRef.current = pendingPlaySongId;
      toggle(catalogSong);
    }
  }, [pendingPlaySongId, songsById, toggle]);

  const startPlayback = useCallback(
    (post: PostView) => {
      const appleSongId = post.song?.appleSongId;
      if (!appleSongId) {
        return;
      }
      const catalogSong = songsById.get(appleSongId);
      if (catalogSong) {
        setPendingPlaySongId(null);
        playedPendingRef.current = null;
        toggle(catalogSong);
      } else {
        playedPendingRef.current = null;
        setPendingPlaySongId(appleSongId);
      }
    },
    [songsById, toggle],
  );

  const handleSelectPost = useCallback((target: FocusTarget) => {
    setFocusedTarget(target);
    setFocusedUnsealed(false);
  }, []);

  const handleUnsealFocused = useCallback(() => {
    if (!focusedTarget) {
      return;
    }
    setFocusedUnsealed(true);
    if ("vibrate" in navigator) {
      navigator.vibrate(12);
    }
    startPlayback(focusedTarget.post);
  }, [focusedTarget, startPlayback]);

  const handleCloseFocus = useCallback(() => {
    closePlayer();
    setPendingPlaySongId(null);
    playedPendingRef.current = null;
    setFocusedUnsealed(false);
    setFocusedTarget(null);
  }, [closePlayer]);

  const handleShuffle = useCallback(() => {
    closePlayer();
    setFocusedUnsealed(false);
    setFocusedTarget(null);
    setPendingPlaySongId(null);
    playedPendingRef.current = null;
    scrollerRef.current?.scrollTo({ top: 0, behavior: "instant" });
    reload();
  }, [closePlayer, reload]);

  const focusedSongId = focusedTarget?.post.song?.appleSongId;
  const focusedPlaying =
    Boolean(focusedSongId) && activePlayingId === focusedSongId && playerStatus === "playing";

  return (
    <div {...stylexProps(styles.root)}>
      <DiscoverChrome
        backLabel={authState.user ? "チャットに戻る" : "トップに戻る"}
        onShuffle={handleShuffle}
      />

      {isLoading ? (
        <main {...stylexProps(styles.centerState)}>
          <p {...stylexProps(styles.stateText)}>ブラインド CD を並べています…</p>
        </main>
      ) : errorMessage && posts.length === 0 ? (
        <main {...stylexProps(styles.centerState)}>
          <p {...stylexProps(styles.stateText)}>{errorMessage}</p>
          <button type="button" onClick={reload} {...stylexProps(styles.retryButton)}>
            もう一度読み込む
          </button>
        </main>
      ) : posts.length === 0 ? (
        <main {...stylexProps(styles.centerState)}>
          <p {...stylexProps(styles.stateText)}>まだ公開されている感想がありません</p>
          <Link to="/" {...stylexProps(styles.retryButton)}>
            トップへ戻る
          </Link>
        </main>
      ) : (
        <div ref={scrollerRef} {...stylexProps(styles.scroller)}>
          <div {...stylexProps(styles.virtualCanvas(totalHeight))}>
            {posts.slice(startIndex, endIndex + 1).map((post, offset) => {
              const index = startIndex + offset;
              const top = FEED_PAD_TOP + index * CARD_ROW_HEIGHT;
              return (
                <div key={post.id} {...stylexProps(styles.virtualRow(top, CARD_ROW_HEIGHT))}>
                  <BlindCdFeedCard post={post} onSelect={handleSelectPost} />
                </div>
              );
            })}
          </div>

          {!hasMore ? (
            <div {...stylexProps(styles.feedEnd)}>
              <p {...stylexProps(styles.stateText)}>いまあるブラインド CD をすべて巡りました</p>
              <button type="button" onClick={handleShuffle} {...stylexProps(styles.retryButton)}>
                シャッフルしてもう一度聴く
              </button>
            </div>
          ) : isFetchingMore ? (
            <div {...stylexProps(styles.moreIndicator)} aria-live="polite">
              次の CD を読み込み中…
            </div>
          ) : null}
        </div>
      )}

      {focusedTarget ? (
        <FocusedCdOverlay
          target={focusedTarget}
          unsealed={focusedUnsealed}
          playing={focusedPlaying}
          onUnseal={handleUnsealFocused}
          onTogglePlay={() => startPlayback(focusedTarget.post)}
          onClose={handleCloseFocus}
        />
      ) : null}
    </div>
  );
}

const styles = create({
  root: {
    position: "relative",
    width: "100%",
    height: "100dvh",
    overflow: "hidden",
    WebkitFontSmoothing: "antialiased",
    color: "#f5f1ea",
    backgroundColor: "#171213",
    backgroundImage:
      "radial-gradient(circle at 50% 42%, rgba(114, 66, 70, 0.32) 0%, rgba(23, 18, 19, 0.96) 68%)",
  },
  chrome: {
    position: "absolute",
    top: "calc(env(safe-area-inset-top, 0px) + 12px)",
    right: 16,
    left: 16,
    zIndex: 10,
    display: "grid",
    gridTemplateColumns: "40px 1fr 40px",
    alignItems: "center",
    pointerEvents: "none",
  },
  chromeCenter: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
  },
  brandPill: {
    fontSize: 11,
    fontWeight: 700,
    color: "rgba(245, 241, 234, 0.88)",
    letterSpacing: "0.18em",
  },
  roundButton: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    padding: 0,
    color: "#f5f1ea",
    textDecoration: "none",
    pointerEvents: "auto",
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "rgba(245, 241, 234, 0.1)",
    borderStyle: "none",
    borderRadius: 9999,
    backdropFilter: "blur(8px)",
    transform: { default: null, ":active": "scale(0.92)" },
    transition: `transform 160ms ${motion.easeOut}, background-color 150ms ease`,
  },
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
    width: "min(100%, 440px)",
    height: "100%",
    padding: 0,
    touchAction: "pan-y",
    cursor: "pointer",
    outline: "none",
    backgroundColor: "transparent",
    borderStyle: "none",
  },
  feedCardImg: {
    width: "min(92vw, 410px)",
    height: "min(92vw, 410px)",
    pointerEvents: "none",
    userSelect: "none",
    objectFit: "contain",
  },
  focusOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 30,
    display: "flex",
    flexDirection: "column",
    width: "100%",
    height: "100dvh",
    touchAction: "none",
    backgroundColor: "#171213",
    backgroundImage:
      "radial-gradient(circle at 50% 45%, rgba(114, 66, 70, 0.36) 0%, rgba(20, 15, 16, 0.98) 70%)",
  },
  focusOverlayEntering: {
    opacity: 0,
  },
  focusOverlayVisible: {
    opacity: 1,
    transition: `opacity 240ms ${motion.easeOut}`,
  },
  focusOverlaySettled: {
    transition: `transform 200ms ${motion.easeOut}, opacity 220ms ${motion.easeOut}`,
  },
  focusOverlayDrag: (y: number, opacity: number) => ({
    opacity,
    transform: `translateY(${y}px)`,
  }),
  focusStage: {
    position: "relative",
    display: "grid",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    placeItems: "center",
    width: "100%",
    minHeight: 0,
    paddingTop: "calc(env(safe-area-inset-top, 0px) + 48px)",
    paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 12px)",
  },
  focusStageInner: {
    position: "absolute",
    inset: 0,
    opacity: 0,
    transition: `opacity 200ms ${motion.easeOut} 140ms`,
  },
  focusStageInnerVisible: {
    opacity: 1,
  },
  focusGhost: {
    position: "relative",
    zIndex: 2,
    width: "min(92vw, 410px)",
    height: "min(92vw, 410px)",
    pointerEvents: "none",
    userSelect: "none",
    objectFit: "contain",
    transition: `transform 320ms ${motion.easeOut}, opacity 180ms ease`,
  },
  focusGhostFrom: (dx: number, dy: number, scale: number) => ({
    transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
  }),
  focusGhostCenter: {
    transform: "translate3d(0, 0, 0) scale(1)",
  },
  focusGhostHidden: {
    opacity: 0,
  },
  peelHint: {
    position: "absolute",
    right: 0,
    bottom: "calc(env(safe-area-inset-bottom, 0px) + 26px)",
    left: 0,
    margin: 0,
    fontSize: 13,
    fontWeight: 600,
    color: "rgba(245, 241, 234, 0.72)",
    textAlign: "center",
    letterSpacing: "0.03em",
    pointerEvents: "none",
  },
  centerState: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    height: "100%",
    paddingInline: 24,
    textAlign: "center",
  },
  feedEnd: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: 40,
    paddingInline: 24,
    textAlign: "center",
  },
  stateText: {
    margin: 0,
    fontSize: 15,
    color: "rgba(245, 241, 234, 0.78)",
  },
  retryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    paddingBlock: 10,
    paddingInline: 20,
    fontSize: 14,
    fontWeight: 600,
    color: "#1b1416",
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: "#f5f1ea",
    borderStyle: "none",
    borderRadius: 9999,
  },
  moreIndicator: {
    paddingBlock: 20,
    fontSize: 12,
    color: "rgba(245, 241, 234, 0.56)",
    textAlign: "center",
  },
});
