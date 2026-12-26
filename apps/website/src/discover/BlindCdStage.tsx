import { create, props as stylexProps } from "@stylexjs/stylex";
import { tryFn } from "errore";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  BLIND_CD_CAMERA_FOV,
  BLIND_CD_PEEL_COMMIT_THRESHOLD,
  BLIND_CD_TONE_MAPPING_EXPOSURE,
  addBlindCdStudioLights,
  computeBlindCdCameraPlacement,
  computeBlindCdSealPeel,
  createBlindCDAsset,
  createBlindCdTiltState,
  hitTestBlindCdSealArea,
  hitTestBlindCdSurface,
  setBlindCdDeviceAngles,
  stepBlindCdTilt,
} from "app-core/blind-cd-asset";
import type {
  BlindCDAssetInstance,
  BlindCdPointerRatio,
  BlindCdTiltState,
} from "app-core/blind-cd-asset";
import { createGlslCaseMaterials } from "app-core/blind-cd-asset-glsl";
import {
  ACESFilmicToneMapping,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { artworkUrl } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { useReducedMotion } from "#/reel/use-reduced-motion";
import { domBlindCdTextures, loadImage } from "./blind-cd-dom-textures";
import { postToBlindCDProps } from "./blind-cd-props";
import { requestDeviceTiltPermission, subscribeDeviceTilt } from "./blind-cd-device-tilt";
import { blindCdSfx } from "./blind-cd-sfx";
import type { BlindCdSurface } from "./blind-cd-sfx";
import { useDiscover } from "./DiscoverContext";

const ENVELOPE_BASE_URL = "/assets/envelope_blank_sticker.jpg";

let envelopeBaseImgPromise: Promise<HTMLImageElement | null> | null = null;

function getEnvelopeBaseImage(): Promise<HTMLImageElement | null> {
  envelopeBaseImgPromise ??= loadImage(ENVELOPE_BASE_URL);
  return envelopeBaseImgPromise;
}

type StageAnimState = {
  unsealed: boolean;
  playing: boolean;
  reducedMotion: boolean;
  tilt: BlindCdTiltState;
};

type StageStatus = "loading" | "ready" | "error";

type SceneHandle = {
  asset: BlindCDAssetInstance<HTMLImageElement>;
  camera: PerspectiveCamera;
};

function pointerRatio(clientX: number, clientY: number, rect: DOMRect): BlindCdPointerRatio {
  return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
}

function mountBlindCdScene({
  container,
  post,
  stateRef,
  handleRef,
  onStatus,
}: {
  container: HTMLDivElement;
  post: PostView;
  stateRef: RefObject<StageAnimState>;
  handleRef: RefObject<SceneHandle | null>;
  onStatus: (status: StageStatus) => void;
}) {
  let cancelled = false;
  let rafId = 0;
  let asset: BlindCDAssetInstance<HTMLImageElement> | null = null;
  let renderer: WebGLRenderer | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let canvas: HTMLCanvasElement | null = null;

  const boot = async () => {
    const createdRenderer = tryFn(
      () =>
        new WebGLRenderer({
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        }),
    );
    if (createdRenderer instanceof Error) {
      if (!cancelled) {
        onStatus("error");
      }
      return;
    }

    const envBaseImg = await getEnvelopeBaseImage();
    if (cancelled) {
      createdRenderer.dispose();
      return;
    }

    const cdProps = postToBlindCDProps(post, null);
    const createdAsset = tryFn(() =>
      createBlindCDAsset({
        textures: domBlindCdTextures,
        envelopeBaseImage: envBaseImg,
        props: cdProps,
        createCaseMaterials: createGlslCaseMaterials,
      }),
    );
    if (createdAsset instanceof Error) {
      createdRenderer.dispose();
      onStatus("error");
      return;
    }

    renderer = createdRenderer;
    asset = createdAsset;

    if (stateRef.current.unsealed) {
      asset.setStage(2);
    }

    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = BLIND_CD_TONE_MAPPING_EXPOSURE;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new Scene();
    const camera = new PerspectiveCamera(BLIND_CD_CAMERA_FOV, 1, 0.5, 60);
    handleRef.current = { asset, camera };
    addBlindCdStudioLights(scene);

    scene.add(asset.root);

    canvas = renderer.domElement;
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    container.append(canvas);

    let camTargetY = 0.08;
    let camTargetZ = 7.8;

    const updateSize = () => {
      if (!renderer) {
        return;
      }
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      const placement = computeBlindCdCameraPlacement(w, h, stateRef.current.unsealed);
      camera.fov = placement.fov;
      camTargetY = placement.y;
      camTargetZ = placement.z;
      camera.position.set(0, camTargetY, camTargetZ);
      camera.updateProjectionMatrix();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      asset?.setRefractionSize(w, h, dpr);
    };
    updateSize();

    // 初回の 3D フレームを正面 (0,0,0) で描画し終えてから ready を通知し、ゴースト画像からの切替グリッチを防ぐ
    asset.root.rotation.set(0, 0, 0);
    asset.update(0);
    asset.renderWithRefraction(renderer, scene, camera);

    resizeObserver = new ResizeObserver(updateSize);
    resizeObserver.observe(container);
    onStatus("ready");

    const artTemplate = post.song?.artworkUrl;
    if (artTemplate) {
      void loadImage(artworkUrl(artTemplate, 600)).then((jacketImg) => {
        if (!cancelled && asset && jacketImg) {
          asset.updateProps({ jacketImg });
        }
      });
    }

    let warmedUp = stateRef.current.unsealed;
    const mountStart = performance.now();
    let lastTime = mountStart;
    const tick = (now: number) => {
      if (cancelled || !renderer || !asset) {
        return;
      }
      if (!warmedUp && now - mountStart > 120) {
        warmedUp = true;
        asset.warmupRefraction(renderer, scene, camera);
      }
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const st = stateRef.current;

      // 開封時にカメラを滑らかに引いて CD カバーと封筒全体が収まる構図へ移す
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const placement = computeBlindCdCameraPlacement(w, h, st.unsealed);
      camTargetY = placement.y;
      camTargetZ = placement.z;
      const camLerp = 1 - Math.exp(-dt * 6);
      camera.position.y += (camTargetY - camera.position.y) * camLerp;
      camera.position.z += (camTargetZ - camera.position.z) * camLerp;

      stepBlindCdTilt(asset.root, st.tilt, dt, st.reducedMotion);

      asset.update(dt);
      asset.renderWithRefraction(renderer, scene, camera);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
  };

  void boot();

  return () => {
    cancelled = true;
    window.cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
    handleRef.current = null;
    asset?.dispose();
    renderer?.dispose();
    if (canvas && canvas.parentElement === container) {
      container.removeChild(canvas);
    }
  };
}

type BlindCdStageProps = {
  post: PostView;
  onReady?: () => void;
  onPeelingChange?: (peeling: boolean) => void;
};

/**
 * フォーカス中の 1 枚のブラインド CD を app-core の共有アセット（createBlindCDAsset）で実時間 3D 描画するステージ。
 * タップまたはシールのドラッグ剥がしで開封し、CD カバー（上）と封筒の感想全体（下）が同時に収まる構図へ滑らかに移る。
 */
export function BlindCdStage({ post, onReady, onPeelingChange }: BlindCdStageProps) {
  const { focusedUnsealed: unsealed, focusedPlaying: playing, focusedLocked } = useDiscover().state;
  const { unsealFocused, toggleFocusedPlay } = useDiscover().actions;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const reducedMotion = useReducedMotion();
  const [status, setStatus] = useState<StageStatus>("loading");

  const stateRef = useRef<StageAnimState>({
    unsealed,
    playing,
    reducedMotion,
    tilt: createBlindCdTiltState(),
  });

  const peelDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    lastT: number;
    active: boolean;
    progress: number;
    hapticFired: boolean;
  } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastRubPointRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const hitSurfaceRef = useRef<BlindCdSurface | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    return () => {
      blindCdSfx.stopCoverRub();
      blindCdSfx.stopSealPeel();
    };
  }, []);

  useEffect(
    () =>
      subscribeDeviceTilt((angles) => {
        setBlindCdDeviceAngles(stateRef.current.tilt, angles);
      }),
    [],
  );

  useEffect(() => {
    stateRef.current.unsealed = unsealed;
    stateRef.current.playing = playing;
    stateRef.current.reducedMotion = reducedMotion;
  }, [unsealed, playing, reducedMotion]);

  useEffect(() => {
    const asset = handleRef.current?.asset;
    if (!asset) {
      return;
    }
    asset.setManualSealPeel(null);
    asset.setStage(unsealed ? 2 : 0);
  }, [unsealed, status]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    return mountBlindCdScene({
      container,
      post,
      stateRef,
      handleRef,
      onStatus: (next) => {
        setStatus(next);
        if (next === "ready") {
          onReady?.();
        }
      },
    });
  }, [post, onReady]);

  const updateTiltFromPointer = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const { tilt } = stateRef.current;
    tilt.touching = true;
    tilt.targetPointerX = Math.max(-1, Math.min(1, nx));
    tilt.targetPointerY = Math.max(-1, Math.min(1, ny));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    blindCdSfx.unlock();
    updateTiltFromPointer(e);
    activePointerIdRef.current = e.pointerId;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    lastRubPointRef.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    suppressClickRef.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    // 3D CD 本体を触っている間はチルト／シール剥がし操作とみなし、親のスワイプ戻しを抑止する
    const handle = handleRef.current;
    const pointer = pointerRatio(e.clientX, e.clientY, rect);
    const surface = handle
      ? hitTestBlindCdSurface(pointer, handle.asset, handle.camera, unsealed)
      : null;
    hitSurfaceRef.current = surface;
    if (surface) {
      onPeelingChange?.(true);
    }
    if (unsealed) {
      return;
    }
    if (!handle || !hitTestBlindCdSealArea(pointer, handle.asset, handle.camera)) {
      return;
    }
    peelDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      lastT: e.timeStamp,
      active: false,
      progress: 0,
      hapticFired: false,
    };
    onPeelingChange?.(true);
    tryFn(() => e.currentTarget.setPointerCapture(e.pointerId));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    updateTiltFromPointer(e);
    if (pointerStartRef.current) {
      const dist = Math.hypot(
        e.clientX - pointerStartRef.current.x,
        e.clientY - pointerStartRef.current.y,
      );
      if (dist > 12) {
        suppressClickRef.current = true;
      }
    }
    const drag = peelDragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.startX;
      const dy = drag.startY - e.clientY; // 上方向へドラッグで正
      const stepDx = e.clientX - drag.lastX;
      const stepDy = drag.lastY - e.clientY;
      const dt = Math.max(8, e.timeStamp - drag.lastT);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      drag.lastT = e.timeStamp;

      // 斜め方向への引っ張りも含めて剥がし距離と角度バイアスを算出
      const peel = computeBlindCdSealPeel(dx, dy);
      if (!drag.active && peel.pullDistance > 6) {
        drag.active = true;
        suppressClickRef.current = true;
      }
      if (drag.active) {
        const prevProgress = drag.progress;
        const nextProgress = peel.progress;
        const deltaProgress = nextProgress - prevProgress;
        drag.progress = nextProgress;
        handleRef.current?.asset.setManualSealPeel(nextProgress, peel.bias);
        if (deltaProgress > 0) {
          const stepSpeed = Math.hypot(stepDx, stepDy) / dt;
          blindCdSfx.updateSealPeel(deltaProgress, Math.min(1, stepSpeed / 1.1));
        }
        if (!drag.hapticFired && nextProgress >= BLIND_CD_PEEL_COMMIT_THRESHOLD) {
          drag.hapticFired = true;
          if ("vibrate" in navigator) {
            navigator.vibrate(8);
          }
        }
      }
      return;
    }

    // 実際に押下ドラッグしている間、指が 3D カバー上にある時だけ素材と速度に連動して物理摩擦音を鳴らす
    const isActivelyDragging =
      activePointerIdRef.current === e.pointerId &&
      (e.pointerType !== "mouse" || (e.buttons & 1) !== 0);
    if (isActivelyDragging && lastRubPointRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      const handle = handleRef.current;
      const currentSurface = handle
        ? hitTestBlindCdSurface(
            pointerRatio(e.clientX, e.clientY, rect),
            handle.asset,
            handle.camera,
            unsealed,
          )
        : null;
      hitSurfaceRef.current = currentSurface;
      if (!currentSurface) {
        blindCdSfx.stopCoverRub();
        lastRubPointRef.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        return;
      }
      const stepDist = Math.hypot(
        e.clientX - lastRubPointRef.current.x,
        e.clientY - lastRubPointRef.current.y,
      );
      if (stepDist >= 1.5) {
        const dt = Math.max(8, e.timeStamp - lastRubPointRef.current.t);
        const speed = Math.min(1, stepDist / dt / 1.4);
        blindCdSfx.updateCoverRub(speed, currentSurface);
        lastRubPointRef.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      }
    }
  };

  const finishPeelDrag = (e: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    activePointerIdRef.current = null;
    pointerStartRef.current = null;
    lastRubPointRef.current = null;
    hitSurfaceRef.current = null;
    blindCdSfx.stopCoverRub();
    stateRef.current.tilt.touching = false;
    stateRef.current.tilt.targetPointerX = 0;
    stateRef.current.tilt.targetPointerY = 0;
    onPeelingChange?.(false);
    const drag = peelDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) {
      blindCdSfx.stopSealPeel();
      return;
    }
    peelDragRef.current = null;
    tryFn(() => e.currentTarget.releasePointerCapture(e.pointerId));

    const asset = handleRef.current?.asset;
    asset?.setManualSealPeel(null);

    if (!cancelled && drag.active && drag.progress >= BLIND_CD_PEEL_COMMIT_THRESHOLD) {
      if (!focusedLocked) {
        blindCdSfx.playSealPeelDetach();
      } else {
        blindCdSfx.stopSealPeel();
      }
      unsealFocused();
    } else {
      blindCdSfx.stopSealPeel();
    }
  };

  const handlePointerLeave = () => {
    activePointerIdRef.current = null;
    lastRubPointRef.current = null;
    blindCdSfx.stopCoverRub();
    stateRef.current.tilt.touching = false;
    stateRef.current.tilt.targetPointerX = 0;
    stateRef.current.tilt.targetPointerY = 0;
  };

  const handleClick = () => {
    requestDeviceTiltPermission();
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (unsealed) {
      toggleFocusedPlay();
    } else {
      unsealFocused();
    }
  };

  const label = unsealed
    ? playing
      ? `${post.song?.title ?? "曲"} を一時停止`
      : `${post.song?.title ?? "曲"} を再生`
    : "シールを上にドラッグ、またはタップして開封して曲を聴く";

  return (
    <button
      type="button"
      onClick={handleClick}
      onTouchStart={() => blindCdSfx.unlock()}
      onTouchEnd={() => {
        blindCdSfx.unlock();
        requestDeviceTiltPermission();
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPeelDrag(e, false)}
      onPointerCancel={(e) => finishPeelDrag(e, true)}
      onPointerLeave={handlePointerLeave}
      aria-label={label}
      {...stylexProps(styles.stageButton)}
    >
      <div
        ref={containerRef}
        {...stylexProps(styles.canvasHost, status === "ready" && styles.canvasReady)}
      />
    </button>
  );
}

const styles = create({
  stageButton: {
    WebkitTapHighlightColor: "transparent",
    position: "relative",
    display: "grid",
    placeItems: "center",
    width: "100%",
    height: "100%",
    padding: 0,
    color: "inherit",
    touchAction: "none",
    cursor: "pointer",
    outline: "none",
    backgroundColor: "transparent",
    borderStyle: "none",
  },
  canvasHost: {
    position: "absolute",
    inset: 0,
    opacity: 0,
  },
  canvasReady: {
    opacity: 1,
  },
});
