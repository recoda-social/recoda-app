import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "#/auth/AuthContext";
import { authClient } from "#/lib/auth-client";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { usePreviewPlayer } from "#/songs/preview-player";
import {
  getCachedBlindCdSnapshot,
  prewarmBlindCdSnapshots,
  renderBlindCdSnapshot,
} from "./blind-cd-snapshot";
import { blindCdSfx } from "./blind-cd-sfx";
import { BlindCdStage } from "./BlindCdStage";
import { BlindCdVirtualFeed } from "./BlindCdVirtualFeed";
import { useBlindFeed } from "./use-blind-feed";
import { useBlindQuota } from "./use-blind-quota";
import type { BlindGateKind } from "./use-blind-quota";

const SWIPE_CLOSE_PX = 52;
const SWIPE_FLICK_MIN_PX = 24;
const SWIPE_FLICK_SPEED = 0.45;
const WHEEL_CLOSE_PX = 44;

function DiscoverMuteButton({ muted, onToggle }: { muted: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={muted}
      aria-label={muted ? "音を出す" : "音を消す"}
      {...stylexProps(styles.roundButton)}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        {muted ? (
          <path
            d="M16 9.5l5 5M21 9.5l-5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : (
          <path
            d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
      </svg>
    </button>
  );
}

function DiscoverChrome({
  backLabel,
  quotaLabel,
  quotaDepleted,
  muted,
  onToggleMute,
  onOpenQuotaGate,
  onShuffle,
}: {
  backLabel: string;
  quotaLabel: string | null;
  quotaDepleted: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onOpenQuotaGate: () => void;
  onShuffle: () => void;
}) {
  return (
    <header {...stylexProps(styles.chrome)}>
      <div {...stylexProps(styles.chromeLeft)}>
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
      </div>

      <div {...stylexProps(styles.chromeCenter)}>
        <span {...stylexProps(styles.brandPill)}>BLIND CD</span>
        {quotaLabel ? (
          quotaDepleted ? (
            <button
              type="button"
              onClick={onOpenQuotaGate}
              {...stylexProps(styles.quotaPillButton)}
            >
              {quotaLabel}
            </button>
          ) : (
            <span {...stylexProps(styles.quotaPill)}>{quotaLabel}</span>
          )
        ) : null}
      </div>

      <div {...stylexProps(styles.chromeRight)}>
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
        <DiscoverMuteButton muted={muted} onToggle={onToggleMute} />
      </div>
    </header>
  );
}

function SignupGateModal({ onSignIn, onClose }: { onSignIn: () => void; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="blind-signup-gate-title"
      onClick={onClose}
      {...stylexProps(styles.gateBackdrop)}
    >
      <div onClick={(e) => e.stopPropagation()} {...stylexProps(styles.gateCard)}>
        <p {...stylexProps(styles.gateEyebrow)}>FREE ACCOUNT</p>
        <h2 id="blind-signup-gate-title" {...stylexProps(styles.gateTitle)}>
          続きを聴くにはアカウント登録
        </h2>
        <p {...stylexProps(styles.gateBody)}>
          未登録で開封できるブラインド CD は 1 枚までです。無料登録すると毎日 1
          枚開封でき、感想を投稿するたびに 3 回追加されます。
        </p>
        <div {...stylexProps(styles.gateActions)}>
          <button type="button" onClick={onSignIn} {...stylexProps(styles.gatePrimaryButton)}>
            Google で無料登録 / ログイン
          </button>
          <button type="button" onClick={onClose} {...stylexProps(styles.gateSecondaryButton)}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}

function ReviewGateModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="blind-review-gate-title"
      onClick={onClose}
      {...stylexProps(styles.gateBackdrop)}
    >
      <div onClick={(e) => e.stopPropagation()} {...stylexProps(styles.gateCard)}>
        <p {...stylexProps(styles.gateEyebrow)}>DAILY LIMIT</p>
        <h2 id="blind-review-gate-title" {...stylexProps(styles.gateTitle)}>
          今日の開封回数を使い切りました
        </h2>
        <p {...stylexProps(styles.gateBody)}>
          毎日 1 回開封できるほか、曲の感想を 1 件投稿するごとに開封回数が 3 回追加されます。
        </p>
        <div {...stylexProps(styles.gateActions)}>
          <Link to="/" {...stylexProps(styles.gatePrimaryButton)}>
            感想を書いて +3 回もらう
          </Link>
          <button type="button" onClick={onClose} {...stylexProps(styles.gateSecondaryButton)}>
            閉じる
          </button>
        </div>
      </div>
    </div>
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
    resetTilt();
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

function computeInitialFlipTransform(
  originRect: FocusTarget["originRect"],
): { dx: number; dy: number; scale: number } | null {
  if (!originRect || typeof window === "undefined") {
    return null;
  }
  const targetSize = Math.min(window.innerWidth * 0.98, 460);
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
  muted,
  peelHint,
  onToggleMute,
  onUnseal,
  onTogglePlay,
  onClose,
}: {
  target: FocusTarget;
  unsealed: boolean;
  playing: boolean;
  muted: boolean;
  peelHint: string;
  onToggleMute: () => void;
  onUnseal: (source: "tap" | "peel") => void;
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
        <div {...stylexProps(styles.chromeLeft)}>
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
        </div>

        <div {...stylexProps(styles.chromeCenter)}>
          <span {...stylexProps(styles.brandPill)}>{unsealed ? "NOW PLAYING" : "SEALED"}</span>
        </div>

        <div {...stylexProps(styles.chromeRight)}>
          <DiscoverMuteButton muted={muted} onToggle={onToggleMute} />
        </div>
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
            onTap={unsealed ? onTogglePlay : () => onUnseal("tap")}
            onReady={handleStageReady}
            onPeelComplete={() => onUnseal("peel")}
            onPeelingChange={(peeling) => {
              peelingRef.current = peeling;
            }}
          />
        </div>
      </div>

      {!unsealed ? (
        <p aria-hidden="true" {...stylexProps(styles.peelHint)}>
          {peelHint}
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
  const authenticated = Boolean(authState.user);
  const { remaining, checkGate, recordOpen } = useBlindQuota({
    authenticated,
    authPending: authState.isPending,
  });
  const { posts, songsById, isLoading, isFetchingMore, hasMore, errorMessage, loadMore, reload } =
    useBlindFeed();

  const player = usePreviewPlayer();
  const {
    toggle,
    close: closePlayer,
    setMuted: setPlayerMuted,
    unlock: unlockPlayer,
  } = player.actions;
  const activePlayingId = player.state.playingId;
  const playerStatus = player.state.status;
  const muted = useSyncExternalStore(
    (fn) => blindCdSfx.subscribe(fn),
    () => blindCdSfx.isMuted(),
    () => false,
  );

  useEffect(() => {
    setPlayerMuted(muted);
  }, [muted, setPlayerMuted]);

  useEffect(() => {
    blindCdSfx.preload();
    return () => {
      closePlayer();
      setPlayerMuted(false);
    };
  }, [closePlayer, setPlayerMuted]);

  const handleToggleMute = useCallback(() => {
    blindCdSfx.unlock();
    unlockPlayer();
    blindCdSfx.setMuted(!blindCdSfx.isMuted());
  }, [unlockPlayer]);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [focusedTarget, setFocusedTarget] = useState<FocusTarget | null>(null);
  const [focusedUnsealed, setFocusedUnsealed] = useState(false);
  const [activeGate, setActiveGate] = useState<BlindGateKind | null>(null);
  const [pendingPlaySongId, setPendingPlaySongId] = useState<string | null>(null);
  const playedPendingRef = useRef<string | null>(null);

  // 取得済みのブラインド CD はスクロール到達前にバックグラウンドで先読みレンダリングしておく
  useEffect(() => {
    if (posts.length > 0) {
      prewarmBlindCdSnapshots(posts);
    }
  }, [posts]);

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

  const handleSelectPost = useCallback(
    (target: FocusTarget) => {
      blindCdSfx.unlock();
      unlockPlayer();
      setFocusedTarget(target);
      setFocusedUnsealed(false);
    },
    [unlockPlayer],
  );

  const handleUnsealFocused = useCallback(
    (source: "tap" | "peel") => {
      if (!focusedTarget) {
        return;
      }
      const post = focusedTarget.post;
      const gate = checkGate(post.id);
      if (gate) {
        setActiveGate(gate);
        return;
      }
      if (source === "tap") {
        blindCdSfx.playSealPeel();
      }
      setFocusedUnsealed(true);
      if ("vibrate" in navigator) {
        navigator.vibrate(12);
      }
      startPlayback(post);
      void recordOpen(post.id).then((result) => {
        if (!result.allowed) {
          closePlayer();
          setFocusedUnsealed(false);
          setActiveGate(result.gate);
        }
      });
    },
    [checkGate, closePlayer, focusedTarget, recordOpen, startPlayback],
  );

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
  const focusedGate = focusedTarget ? checkGate(focusedTarget.post.id) : null;
  const peelHint =
    focusedGate === "signup"
      ? "アカウント登録で 2 枚目を開封できます"
      : focusedGate === "review"
        ? "感想を投稿すると +3 回開封できます"
        : "シールを上にドラッグ、またはタップで開封";

  const quotaDepleted = remaining === 0;
  const quotaLabel =
    remaining === null
      ? null
      : authenticated
        ? remaining > 0
          ? `今日 残り ${remaining} 回`
          : "残り 0 回 · 感想で +3 回"
        : remaining > 0
          ? "お試し 残り 1 回"
          : "お試し終了 · 登録で続ける";

  const handleOpenQuotaGate = useCallback(() => {
    setActiveGate(authenticated ? "review" : "signup");
  }, [authenticated]);

  const handleSignInFromGate = useCallback(() => {
    void authClient.signIn.social({ provider: "google", callbackURL: "/discover" });
  }, []);

  return (
    <div {...stylexProps(styles.root)}>
      <DiscoverChrome
        backLabel={authState.user ? "チャットに戻る" : "トップに戻る"}
        quotaLabel={quotaLabel}
        quotaDepleted={quotaDepleted}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenQuotaGate={handleOpenQuotaGate}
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
        <BlindCdVirtualFeed
          scrollerRef={scrollerRef}
          posts={posts}
          hasMore={hasMore}
          onNeedMore={loadMore}
          renderCard={(post) => <BlindCdFeedCard post={post} onSelect={handleSelectPost} />}
          footer={
            !hasMore ? (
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
            ) : null
          }
        />
      )}

      {focusedTarget ? (
        <FocusedCdOverlay
          target={focusedTarget}
          unsealed={focusedUnsealed}
          playing={focusedPlaying}
          muted={muted}
          peelHint={peelHint}
          onToggleMute={handleToggleMute}
          onUnseal={handleUnsealFocused}
          onTogglePlay={() => startPlayback(focusedTarget.post)}
          onClose={handleCloseFocus}
        />
      ) : null}

      {activeGate === "signup" ? (
        <SignupGateModal onSignIn={handleSignInFromGate} onClose={() => setActiveGate(null)} />
      ) : null}

      {activeGate === "review" ? <ReviewGateModal onClose={() => setActiveGate(null)} /> : null}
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
    color: "#f8f4ee",
    backgroundColor: "#241d1e",
    backgroundImage:
      "radial-gradient(circle at 50% 38%, rgba(196, 152, 134, 0.36) 0%, rgba(46, 36, 37, 0.94) 64%, rgba(30, 23, 24, 1) 100%)",
  },
  chrome: {
    position: "absolute",
    top: "calc(env(safe-area-inset-top, 0px) + 12px)",
    right: 16,
    left: 16,
    zIndex: 10,
    display: "grid",
    gridTemplateColumns: "1fr auto 1fr",
    alignItems: "center",
    pointerEvents: "none",
  },
  chromeLeft: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-start",
  },
  chromeRight: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  chromeCenter: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  brandPill: {
    fontSize: 11,
    fontWeight: 700,
    color: "rgba(245, 241, 234, 0.88)",
    letterSpacing: "0.18em",
  },
  quotaPill: {
    paddingBlock: 2,
    paddingInline: 9,
    fontSize: 11,
    fontWeight: 600,
    color: "rgba(245, 241, 234, 0.78)",
    backgroundColor: "rgba(245, 241, 234, 0.1)",
    borderRadius: 9999,
  },
  quotaPillButton: {
    paddingBlock: 3,
    paddingInline: 10,
    fontSize: 11,
    fontWeight: 700,
    color: "#1b1416",
    pointerEvents: "auto",
    cursor: "pointer",
    backgroundColor: "#f5d7b8",
    borderStyle: "none",
    borderRadius: 9999,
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
  focusOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 30,
    display: "flex",
    flexDirection: "column",
    width: "100%",
    height: "100dvh",
    touchAction: "none",
    backgroundColor: "#241d1e",
    backgroundImage:
      "radial-gradient(circle at 50% 40%, rgba(204, 160, 140, 0.4) 0%, rgba(44, 34, 35, 0.95) 66%, rgba(28, 22, 23, 1) 100%)",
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
    width: "min(98vw, 460px)",
    height: "min(98vw, 460px)",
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
  gateBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    display: "grid",
    placeItems: "center",
    padding: 20,
    backgroundColor: "rgba(18, 13, 14, 0.72)",
    backdropFilter: "blur(10px)",
  },
  gateCard: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    width: "min(100%, 360px)",
    paddingBlock: 26,
    paddingInline: 24,
    textAlign: "center",
    backgroundColor: "#2b2123",
    borderColor: "rgba(245, 241, 234, 0.14)",
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 20,
    boxShadow: "0 20px 60px rgba(0, 0, 0, 0.45)",
  },
  gateEyebrow: {
    margin: 0,
    fontSize: 11,
    fontWeight: 700,
    color: "#f5d7b8",
    letterSpacing: "0.16em",
  },
  gateTitle: {
    margin: 0,
    fontSize: 19,
    fontWeight: 700,
    lineHeight: 1.4,
    color: "#f8f4ee",
  },
  gateBody: {
    margin: 0,
    fontSize: 14,
    lineHeight: 1.7,
    color: "rgba(245, 241, 234, 0.78)",
  },
  gateActions: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    marginTop: 8,
  },
  gatePrimaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingBlock: 13,
    paddingInline: 18,
    fontSize: 14,
    fontWeight: 700,
    color: "#1b1416",
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: "#f5f1ea",
    borderStyle: "none",
    borderRadius: 9999,
  },
  gateSecondaryButton: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingBlock: 11,
    paddingInline: 18,
    fontSize: 13,
    fontWeight: 600,
    color: "rgba(245, 241, 234, 0.72)",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderRadius: 9999,
  },
});
