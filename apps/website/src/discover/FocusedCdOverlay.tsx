import { create, props as stylexProps } from "@stylexjs/stylex";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { motion } from "#/motion.stylex";
import { BlindCdStage } from "./BlindCdStage";
import { useDiscover } from "./DiscoverContext";
import type { FocusTarget } from "./DiscoverContext";

const SWIPE_CLOSE_PX = 52;
const SWIPE_FLICK_MIN_PX = 24;
const SWIPE_FLICK_SPEED = 0.45;
const WHEEL_CLOSE_PX = 44;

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

function useSwipeToDismiss(peelingRef: React.RefObject<boolean>, onClose: () => void) {
  const [dragY, setDragY] = useState(0);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    lastY: number;
    lastT: number;
    speed: number;
    vertical: boolean;
  } | null>(null);
  const wheelTotalRef = useRef(0);

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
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

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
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

  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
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

  const onTouchCancel = () => {
    touchRef.current = null;
    setDragY(0);
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (peelingRef.current || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) {
      return;
    }
    wheelTotalRef.current += Math.abs(e.deltaY);
    if (wheelTotalRef.current >= WHEEL_CLOSE_PX) {
      wheelTotalRef.current = 0;
      onClose();
    }
  };

  return { dragY, onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onWheel };
}

function FocusedCdOverlayContent({ target, chrome }: { target: FocusTarget; chrome: ReactNode }) {
  const { focusedUnsealed: unsealed, focusedGate } = useDiscover().state;
  const { closeFocus } = useDiscover().actions;
  const { post, originRect, snapshotUrl } = target;
  const [entered, setEntered] = useState(false);
  const [stageReady, setStageReady] = useState(false);
  const [initialFlip] = useState(() => computeInitialFlipTransform(originRect));
  const peelingRef = useRef(false);
  const swipe = useSwipeToDismiss(peelingRef, closeFocus);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeFocus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeFocus]);

  const handleStageReady = useCallback(() => {
    setStageReady(true);
  }, []);

  const dragOpacity = Math.max(0.45, 1 - Math.abs(swipe.dragY) / 260);
  const showGhost = Boolean(snapshotUrl) && !unsealed && (!stageReady || !entered);
  const peelHint =
    focusedGate === "signup"
      ? "アカウント登録で 2 枚目を開封できます"
      : focusedGate === "review"
        ? "感想を投稿すると +3 回開封できます"
        : "シールを上にドラッグ、またはタップで開封";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={unsealed ? "ブラインド CD を開封" : "ブラインド CD をフォーカス中"}
      onTouchStart={swipe.onTouchStart}
      onTouchMove={swipe.onTouchMove}
      onTouchEnd={swipe.onTouchEnd}
      onTouchCancel={swipe.onTouchCancel}
      onWheel={swipe.onWheel}
      {...stylexProps(
        styles.focusOverlay,
        entered ? styles.focusOverlayVisible : styles.focusOverlayEntering,
        swipe.dragY === 0
          ? styles.focusOverlaySettled
          : styles.focusOverlayDrag(swipe.dragY, dragOpacity),
      )}
    >
      {chrome}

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
            onReady={handleStageReady}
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
 * タップした 1 枚だけを画面中央にフォーカスするオーバーレイ。
 * children にヘッダー用の chrome パーツを受け取って合成する。
 */
export function FocusedCdOverlay({ children }: { children: ReactNode }) {
  const { focusedTarget } = useDiscover().state;
  if (!focusedTarget) {
    return null;
  }
  return <FocusedCdOverlayContent target={focusedTarget} chrome={children} />;
}

const styles = create({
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
});
