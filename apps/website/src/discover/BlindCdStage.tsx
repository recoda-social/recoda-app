import { create, props as stylexProps } from "@stylexjs/stylex";
import { tryFn } from "errore";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";
import { artworkUrl } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { useReducedMotion } from "#/reel/use-reduced-motion";
import { postToBlindCDProps } from "./blind-cd-props";
import { blindCdSfx } from "./blind-cd-sfx";
import type { BlindCdSurface } from "./blind-cd-sfx";
import { createBlindCDAsset, loadImage } from "./blindCd/createBlindCDAsset";
import type { BlindCDAssetInstance } from "./blindCd/createBlindCDAsset";
import { useDiscover } from "./DiscoverContext";

const ENVELOPE_BASE_URL = "/assets/envelope_blank_sticker.jpg";
const CAMERA_FOV = 36;
const TAN_HALF_FOV = Math.tan(((CAMERA_FOV / 2) * Math.PI) / 180);
const PEEL_DRAG_DISTANCE_PX = 140;
const PEEL_COMMIT_THRESHOLD = 0.42;

let envelopeBaseImgPromise: Promise<HTMLImageElement | null> | null = null;

function getEnvelopeBaseImage(): Promise<HTMLImageElement | null> {
  envelopeBaseImgPromise ??= loadImage(ENVELOPE_BASE_URL);
  return envelopeBaseImgPromise;
}

type StageAnimState = {
  unsealed: boolean;
  playing: boolean;
  reducedMotion: boolean;
  pointerX: number;
  pointerY: number;
  velX: number;
  velY: number;
  targetPointerX: number;
  targetPointerY: number;
  touching: boolean;
};

type StageStatus = "loading" | "ready" | "error";

type SceneHandle = {
  asset: BlindCDAssetInstance;
  camera: PerspectiveCamera;
};

const SNAPSHOT_CAMERA_Z = 5.8;

/**
 * フォーカス時の縦長キャンバスでも、未開封時はリストのスナップショット（正方形・FOV 36°・z=5.8）と
 * 遠近感・端の膨らみまで 100% 同一の投影になるよう FOV とカメラ位置を計算する。
 */
function computeCameraPlacement(width: number, height: number, unsealed: boolean) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = Math.max(0.35, safeW / safeH);
  const listSize = Math.max(1, Math.min(safeW * 0.98, 460));
  const tanHalfFov = TAN_HALF_FOV * (safeH / listSize);
  const fov = (2 * Math.atan(tanHalfFov) * 180) / Math.PI;

  if (!unsealed) {
    return {
      fov,
      y: 0.06,
      z: SNAPSHOT_CAMERA_Z,
    };
  }
  // 開封後は CD カバー（上）と封筒の感想全体（下）が一回り大きく収まる距離にする
  const requiredHeight = 6.55;
  const requiredWidth = 3.72;
  const zForHeight = requiredHeight / (2 * tanHalfFov);
  const zForWidth = requiredWidth / (2 * tanHalfFov * aspect);
  return {
    fov,
    y: -0.14,
    z: Math.min(18, Math.max(zForHeight, zForWidth)),
  };
}

/**
 * 3D レイキャストで可視メッシュ（非表示の再生機などを除外）から触れている面と素材を判別する。
 */
function hitTestCdSurface(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  handle: SceneHandle | null,
  unsealed: boolean,
): BlindCdSurface | null {
  if (!handle) {
    return null;
  }
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(ndcX, ndcY), handle.camera);
  // Three.js の Raycaster は visible=false のオブジェクトにも当たるため、可視の封筒・ケースのみ対象にする
  const targets = unsealed
    ? [handle.asset.envelopeGroup, handle.asset.jewelCaseGroup]
    : [handle.asset.envelopeGroup];
  const hits = raycaster.intersectObjects(targets, true).filter((hit) => {
    let cur = hit.object;
    while (cur) {
      if (!cur.visible) {
        return false;
      }
      if (!cur.parent) {
        break;
      }
      cur = cur.parent;
    }
    return true;
  });
  const first = hits[0];
  if (!first) {
    return null;
  }
  const name = first.object.name;
  if (name === "EnvelopeFront" && first.uv) {
    // 封筒前面の中央に貼られた感想シート領域（滑らかなマット紙）と周囲のクラフト紙を UV で判別
    if (first.uv.x >= 0.16 && first.uv.x <= 0.84 && first.uv.y >= 0.1 && first.uv.y <= 0.74) {
      return "sheet";
    }
    return "kraft";
  }
  if (name === "EnvelopeBack" || name === "SealStickerFront" || name === "SealStickerGlue") {
    return "kraft";
  }
  return "plastic";
}

function hitTestSealArea(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  handle: SceneHandle | null,
): boolean {
  if (!handle) {
    return false;
  }
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(ndcX, ndcY), handle.camera);

  // 1. 封緘シール自体への直接ヒット
  if (raycaster.intersectObjects(handle.asset.sealGroup.children, true).length > 0) {
    return true;
  }
  // 2. 指で掴みやすいよう、封筒上端中央のシール周辺もヒット対象にする
  const envHits = raycaster.intersectObjects(handle.asset.envelopeGroup.children, true);
  const first = envHits[0];
  if (first) {
    const localPt = handle.asset.envelopeGroup.worldToLocal(first.point.clone());
    if (Math.abs(localPt.x) <= 0.72 && localPt.y >= 0.85) {
      return true;
    }
  }
  return false;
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
  let asset: BlindCDAssetInstance | null = null;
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
    const createdAsset = tryFn(() => createBlindCDAsset(envBaseImg, cdProps));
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
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new Scene();
    const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.5, 60);
    handleRef.current = { asset, camera };

    // 柔らかなギャラリー調のスタジオ照明（温かな光で全体を均一に包む）
    scene.add(new HemisphereLight(0xff_fa_f2, 0x5c_4a_46, 1.55));
    const keyLight = new DirectionalLight(0xff_f6_e8, 1.45);
    keyLight.position.set(2.8, 4.8, 7.2);
    scene.add(keyLight);
    const fillLight = new DirectionalLight(0xf6_ef_e6, 0.95);
    fillLight.position.set(-4.5, 1.8, 5.5);
    scene.add(fillLight);
    const rimLight = new DirectionalLight(0xff_e4_c4, 0.7);
    rimLight.position.set(1.5, 3.2, -5.0);
    scene.add(rimLight);
    const lampLight = new PointLight(0xff_f2_df, 1.0, 18, 1.5);
    lampLight.position.set(0, 1.6, 5.2);
    scene.add(lampLight);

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
      const placement = computeCameraPlacement(w, h, stateRef.current.unsealed);
      camera.fov = placement.fov;
      camTargetY = placement.y;
      camTargetZ = placement.z;
      camera.position.set(0, camTargetY, camTargetZ);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    updateSize();

    // 初回の 3D フレームを正面 (0,0,0) で描画し終えてから ready を通知し、ゴースト画像からの切替グリッチを防ぐ
    asset.root.rotation.set(0, 0, 0);
    asset.update(0);
    renderer.render(scene, camera);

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

    const mountStart = performance.now();
    let lastTime = mountStart;
    const tick = (now: number) => {
      if (cancelled || !renderer || !asset) {
        return;
      }
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const st = stateRef.current;

      // 開封時にカメラを滑らかに引いて CD カバーと封筒全体が収まる構図へ移す
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const placement = computeCameraPlacement(w, h, st.unsealed);
      camTargetY = placement.y;
      camTargetZ = placement.z;
      const camLerp = 1 - Math.exp(-dt * 6);
      camera.position.y += (camTargetY - camera.position.y) * camLerp;
      camera.position.z += (camTargetZ - camera.position.z) * camLerp;

      // 2 次のバネ物理（接触中は追従性高く、指を離すと滑らかに減衰して正面へ収束）
      const stiffness = st.touching ? 120 : 68;
      const damping = st.touching ? 18 : 13.5;
      const ax = (st.targetPointerX - st.pointerX) * stiffness - st.velX * damping;
      const ay = (st.targetPointerY - st.pointerY) * stiffness - st.velY * damping;
      st.velX += ax * dt;
      st.velY += ay * dt;
      st.pointerX += st.velX * dt;
      st.pointerY += st.velY * dt;

      // 切替直後はスナップショットと同じ正面 (0,0,0) から始め、450ms かけて穏やかな揺れへ自然に移行する
      const elapsedSec = (now - mountStart) / 1000;
      const idleBlend = Math.min(1, elapsedSec / 0.45);
      const idleY = st.reducedMotion ? 0 : Math.sin(elapsedSec * 1.1) * 0.045 * idleBlend;
      const idleX = st.reducedMotion ? 0 : Math.sin(elapsedSec * 0.85) * 0.022 * idleBlend;
      asset.root.rotation.y = idleY + st.pointerX * 0.34;
      asset.root.rotation.x = idleX + st.pointerY * 0.24;

      asset.update(dt);
      renderer.render(scene, camera);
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
 * フォーカス中の 1 枚のブラインド CD を blind_cd_vite_asset（createBlindCDAsset）で実時間 3D 描画するステージ。
 * タップまたはシールのドラッグ剥がしで開封し、CD カバー（上）と封筒の感想全体（下）が同時に収まる構図へ滑らかに移る。
 */
export function BlindCdStage({ post, onReady, onPeelingChange }: BlindCdStageProps) {
  const { focusedUnsealed: unsealed, focusedPlaying: playing, focusedGate } = useDiscover().state;
  const { unsealFocused, toggleFocusedPlay } = useDiscover().actions;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<SceneHandle | null>(null);
  const reducedMotion = useReducedMotion();
  const [status, setStatus] = useState<StageStatus>("loading");

  const stateRef = useRef<StageAnimState>({
    unsealed,
    playing,
    reducedMotion,
    pointerX: 0,
    pointerY: 0,
    velX: 0,
    velY: 0,
    targetPointerX: 0,
    targetPointerY: 0,
    touching: false,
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
    stateRef.current.touching = true;
    stateRef.current.targetPointerX = Math.max(-1, Math.min(1, nx));
    stateRef.current.targetPointerY = Math.max(-1, Math.min(1, ny));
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
    const surface = hitTestCdSurface(e.clientX, e.clientY, rect, handleRef.current, unsealed);
    hitSurfaceRef.current = surface;
    if (surface) {
      onPeelingChange?.(true);
    }
    if (unsealed) {
      return;
    }
    if (!hitTestSealArea(e.clientX, e.clientY, rect, handleRef.current)) {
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
      const pullDist = dy > 0 ? Math.hypot(dx * 0.72, dy) : 0;
      if (!drag.active && pullDist > 6) {
        drag.active = true;
        suppressClickRef.current = true;
      }
      if (drag.active) {
        const prevProgress = drag.progress;
        const nextProgress = Math.max(0, Math.min(1, pullDist / PEEL_DRAG_DISTANCE_PX));
        const deltaProgress = nextProgress - prevProgress;
        const bias = Math.max(-1, Math.min(1, dx / Math.max(52, Math.abs(dy) + 32)));
        drag.progress = nextProgress;
        handleRef.current?.asset.setManualSealPeel(nextProgress, bias);
        if (deltaProgress > 0) {
          const stepSpeed = Math.hypot(stepDx, stepDy) / dt;
          blindCdSfx.updateSealPeel(deltaProgress, Math.min(1, stepSpeed / 1.1));
        }
        if (!drag.hapticFired && nextProgress >= PEEL_COMMIT_THRESHOLD) {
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
      const currentSurface = hitTestCdSurface(
        e.clientX,
        e.clientY,
        rect,
        handleRef.current,
        unsealed,
      );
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
    stateRef.current.touching = false;
    stateRef.current.targetPointerX = 0;
    stateRef.current.targetPointerY = 0;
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

    if (!cancelled && drag.active && drag.progress >= PEEL_COMMIT_THRESHOLD) {
      if (!focusedGate) {
        blindCdSfx.playSealPeelDetach();
      } else {
        blindCdSfx.stopSealPeel();
      }
      unsealFocused("peel");
    } else {
      blindCdSfx.stopSealPeel();
    }
  };

  const handlePointerLeave = () => {
    activePointerIdRef.current = null;
    lastRubPointRef.current = null;
    blindCdSfx.stopCoverRub();
    stateRef.current.touching = false;
    stateRef.current.targetPointerX = 0;
    stateRef.current.targetPointerY = 0;
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (unsealed) {
      toggleFocusedPlay();
    } else {
      unsealFocused("tap");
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
      onTouchEnd={() => blindCdSfx.unlock()}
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
