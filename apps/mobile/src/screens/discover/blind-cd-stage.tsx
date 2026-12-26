import type { PostView } from "app-core";
import { postToBlindCDMetadata } from "app-core/blind-cd";
import type { BlindCdSurface } from "app-core/blind-cd";
import {
  BLIND_CD_CAMERA_FOV,
  BLIND_CD_PEEL_COMMIT_THRESHOLD,
  addBlindCdStudioLights,
  computeBlindCdCameraPlacement,
  computeBlindCdSealPeel,
  createBlindCDAsset,
  createBlindCdTiltState,
  hitTestBlindCdSealArea,
  hitTestBlindCdSurface,
  metadataToBlindCDProps,
  setBlindCdDeviceAngles,
  stepBlindCdTilt,
} from "app-core/blind-cd-asset";
import type {
  BlindCDAssetInstance,
  BlindCdPointerRatio,
  BlindCdTiltState,
} from "app-core/blind-cd-asset";
import { createTslCaseMaterials } from "app-core/blind-cd-asset-tsl";
import { tryFn } from "errore";
import { Image } from "expo-image";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, PixelRatio, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import {
  GestureDetector,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from "react-native-gesture-handler";
import { useReducedMotion } from "react-native-reanimated";
import type { SkImage } from "react-native-skia";
import { StyleSheet } from "react-native-unistyles";
import { Canvas, cancelAnimationFrame, requestAnimationFrame } from "react-native-webgpu";
import type { CanvasRef } from "react-native-webgpu";
import { PerspectiveCamera, Scene } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import { mobileBlindCdSfx } from "./blind-cd-sfx.ts";
import {
  loadEnvelopeBaseImage,
  loadJacketImage,
  skiaBlindCdTextures,
} from "./blind-cd-skia-canvas.ts";
import { getCachedBlindCdSnapshot, setBlindCdSnapshotsPaused } from "./blind-cd-snapshot.ts";
import { createBlindCdViewRenderer } from "./blind-cd-webgpu.ts";
import { useDiscoverContext } from "./DiscoverContext.ts";
import { useBlindCdHaptics } from "./use-blind-cd-haptics.ts";
import { useDeviceTilt } from "./use-device-tilt.ts";

export type StageAnimState = {
  unsealed: boolean;
  reducedMotion: boolean;
  tilt: BlindCdTiltState;
};

type StageStatus = "loading" | "ready" | "error";

export type StageSize = { width: number; height: number };

export type SceneHandle = {
  asset: BlindCDAssetInstance<SkImage>;
  camera: PerspectiveCamera;
  size: StageSize;
  /** 描画サイズとカメラだけを新しい大きさに合わせる。シーンは作り直さない。 */
  resize: (size: StageSize) => void;
};

/** 描画ループと指の操作が読み書きする、ステージの実行時の状態。 */
export type StageRuntimeState = {
  readonly anim: StageAnimState;
  handle: SceneHandle | null;
  /** ステージの最新の大きさ（pt）。レイアウトが変わるたびに更新する。 */
  size: StageSize | null;
};

/**
 * Web の BlindCdStage の mountBlindCdScene と同じ手順で、共有アセットを WebGPU のキャンバスに描き続ける。
 * テクスチャがすべて入り、正面 (0, 0, 0) の 1 枚目を描き終えてから ready を伝える。
 */
function mountBlindCdScene({
  canvas,
  post,
  runtime,
  onStatus,
}: {
  canvas: CanvasRef;
  post: PostView;
  runtime: StageRuntime;
  onStatus: (status: StageStatus) => void;
}): () => void {
  const initialSize = runtime.size;
  if (!initialSize) {
    return () => undefined;
  }
  // レイアウトが変わったら resize で差し替える（シーンは作り直さない）
  let size = initialSize;
  let cancelled = false;
  let rafId: number | null = null;
  let asset: BlindCDAssetInstance<SkImage> | null = null;
  let renderer: WebGPURenderer | null = null;

  const boot = async () => {
    const context = tryFn(() => canvas.getContext("webgpu"));
    if (context instanceof Error || !context) {
      onStatus("error");
      return;
    }
    const dpr = Math.min(PixelRatio.get(), 2);
    context.canvas.width = Math.max(1, Math.floor(size.width * dpr));
    context.canvas.height = Math.max(1, Math.floor(size.height * dpr));

    const createdRenderer = await createBlindCdViewRenderer(context);
    if (createdRenderer instanceof Error) {
      if (!cancelled) {
        onStatus("error");
      }
      return;
    }
    if (cancelled) {
      void createdRenderer.dispose();
      return;
    }
    renderer = createdRenderer;
    renderer.setPixelRatio(dpr);
    renderer.setSize(size.width, size.height, false);

    const envelopeBaseImage = await loadEnvelopeBaseImage();
    if (cancelled) {
      return;
    }
    const createdAsset = tryFn(() =>
      createBlindCDAsset({
        textures: skiaBlindCdTextures,
        envelopeBaseImage,
        props: metadataToBlindCDProps(postToBlindCDMetadata(post)),
        createCaseMaterials: createTslCaseMaterials,
      }),
    );
    if (createdAsset instanceof Error) {
      onStatus("error");
      return;
    }
    asset = createdAsset;
    asset.setRefractionSize(size.width, size.height, dpr);
    if (runtime.anim.unsealed) {
      asset.setStage(2);
    }

    const scene = new Scene();
    const camera = new PerspectiveCamera(BLIND_CD_CAMERA_FOV, size.width / size.height, 0.5, 60);
    addBlindCdStudioLights(scene);
    scene.add(asset.root);
    const placement = computeBlindCdCameraPlacement(size.width, size.height, runtime.anim.unsealed);
    camera.fov = placement.fov;
    camera.position.set(0, placement.y, placement.z);
    camera.updateProjectionMatrix();
    const activeRenderer = renderer;
    const activeAsset = asset;
    const handle: SceneHandle = {
      asset,
      camera,
      size,
      resize: (next) => {
        size = next;
        handle.size = next;
        activeRenderer.setSize(next.width, next.height, false);
        activeAsset.setRefractionSize(next.width, next.height, dpr);
        camera.aspect = next.width / next.height;
        camera.fov = computeBlindCdCameraPlacement(
          next.width,
          next.height,
          runtime.anim.unsealed,
        ).fov;
        camera.updateProjectionMatrix();
      },
    };
    runtime.handle = handle;
    // 読み込みの間にレイアウトが変わっていたら、最新の大きさに合わせる
    if (
      runtime.size &&
      (runtime.size.width !== size.width || runtime.size.height !== size.height)
    ) {
      handle.resize(runtime.size);
    }

    await asset.whenReady();
    if (cancelled) {
      return;
    }
    asset.root.rotation.set(0, 0, 0);
    asset.update(0);
    asset.renderWithRefraction(renderer, scene, camera);
    context.present();
    onStatus("ready");

    void loadJacketImage(post.song?.artworkUrl).then((jacketImg) => {
      if (!cancelled && asset && jacketImg) {
        asset.updateProps({ jacketImg });
      }
    });

    let warmedUp = runtime.anim.unsealed;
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
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      const st = runtime.anim;

      // 開封時にカメラを滑らかに引いて、CD カバーと封筒全体が収まる構図へ移す
      const target = computeBlindCdCameraPlacement(size.width, size.height, st.unsealed);
      const camLerp = 1 - Math.exp(-dt * 6);
      camera.position.y += (target.y - camera.position.y) * camLerp;
      camera.position.z += (target.z - camera.position.z) * camLerp;

      stepBlindCdTilt(asset.root, st.tilt, dt, st.reducedMotion);
      asset.update(dt);
      asset.renderWithRefraction(renderer, scene, camera);
      context.present();
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  };

  void boot();

  return () => {
    cancelled = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
    }
    runtime.handle = null;
    asset?.dispose();
    void renderer?.dispose();
  };
}

function pointerRatio(x: number, y: number, size: StageSize): BlindCdPointerRatio {
  return { x: x / size.width, y: y / size.height };
}

type PeelDrag = {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  lastT: number;
  active: boolean;
  progress: number;
  snapFired: boolean;
};

type StageHaptics = ReturnType<typeof useBlindCdHaptics>;

/** 操作のたびに読む、最新の props と振動の口。レンダーのあとに effect で入れ替える。 */
type StageInteractionInputs = {
  haptics: StageHaptics;
  unsealed: boolean;
  onUnseal: () => void;
  onOpenDetail: () => void;
};

export type StageInteraction = {
  setInputs: (next: StageInteractionInputs) => void;
  down: (x: number, y: number) => void;
  move: (x: number, y: number) => void;
  up: (cancelled: boolean) => void;
  tap: () => void;
};

/** 指の位置に合わせて、封筒を傾ける目標を決める（Web と同じく、中心から端までを -1〜1 にする）。 */
function updateTilt(runtime: StageRuntimeState, x: number, y: number): void {
  const size = runtime.handle?.size;
  if (!size) {
    return;
  }
  const { tilt } = runtime.anim;
  tilt.touching = true;
  tilt.targetPointerX = Math.max(-1, Math.min(1, (x / size.width) * 2 - 1));
  tilt.targetPointerY = Math.max(-1, Math.min(1, (y / size.height) * 2 - 1));
}

function resetTilt(runtime: StageRuntimeState): void {
  const { tilt } = runtime.anim;
  tilt.touching = false;
  tilt.targetPointerX = 0;
  tilt.targetPointerY = 0;
}

/**
 * 開封後にこすっている間、指の下の素材を調べ直す間隔（ms）。
 * 開封後は CD ケースもレイキャストで調べるので重く、指の動きのたびには調べない。
 * 封をしている間は形の式で求めるので軽く、指の動きのたびに調べる。
 */
const RUB_HIT_INTERVAL_MS = 32;

function surfaceAt(
  runtime: StageRuntimeState,
  x: number,
  y: number,
  unsealed: boolean,
): BlindCdSurface | null {
  const handle = runtime.handle;
  if (!handle) {
    return null;
  }
  return hitTestBlindCdSurface(
    pointerRatio(x, y, handle.size),
    handle.asset,
    handle.camera,
    unsealed,
  );
}

/**
 * Web の BlindCdStage のポインター操作（チルト・素材ごとの摩擦音・シール剥がし・タップ）を同じ順に行う。
 * 指の位置は、ステージの左上を原点にした pt で受け取る。
 */
export function createStageInteraction(runtime: StageRuntimeState): StageInteraction {
  let inputs: StageInteractionInputs | null = null;
  let peelDrag: PeelDrag | null = null;
  let lastRub: { x: number; y: number; t: number } | null = null;
  // 最後に調べた指の下の素材と、調べた時刻
  let rubHit: { surface: BlindCdSurface | null; t: number } | null = null;

  const rubSurfaceAt = (x: number, y: number, now: number, unsealed: boolean) => {
    if (unsealed && rubHit && now - rubHit.t < RUB_HIT_INTERVAL_MS) {
      return rubHit.surface;
    }
    const surface = surfaceAt(runtime, x, y, unsealed);
    rubHit = { surface, t: now };
    return surface;
  };

  const movePeel = (drag: PeelDrag, x: number, y: number, now: number, haptics: StageHaptics) => {
    const dt = Math.max(8, now - drag.lastT);
    const stepDistance = Math.hypot(x - drag.lastX, drag.lastY - y);
    drag.lastX = x;
    drag.lastY = y;
    drag.lastT = now;

    // 斜め方向への引っ張りも含めて剥がし量と角度を出す（上へのドラッグが正）
    const peel = computeBlindCdSealPeel(x - drag.startX, drag.startY - y);
    if (!drag.active && peel.pullDistance > 6) {
      drag.active = true;
    }
    if (!drag.active) {
      return;
    }
    const deltaProgress = peel.progress - drag.progress;
    drag.progress = peel.progress;
    runtime.handle?.asset.setManualSealPeel(peel.progress, peel.bias);
    const speed = Math.min(1, stepDistance / dt / 1.1);
    if (deltaProgress > 0) {
      mobileBlindCdSfx.updateSealPeel(deltaProgress, speed);
      haptics.updateSurfaceFriction(speed, "plastic");
    }
    if (!drag.snapFired && peel.progress >= BLIND_CD_PEEL_COMMIT_THRESHOLD) {
      drag.snapFired = true;
      haptics.triggerSealMicroSnap(speed);
    }
  };

  // 指が 3D のカバー上にある間だけ、素材と速さに合わせて摩擦音と振動を出す
  const moveRub = (x: number, y: number, now: number, current: StageInteractionInputs) => {
    if (!lastRub) {
      return;
    }
    const surface = rubSurfaceAt(x, y, now, current.unsealed);
    if (!surface) {
      mobileBlindCdSfx.stopCoverRub();
      current.haptics.updateSurfaceFriction(0, "kraft");
      lastRub = { x, y, t: now };
      return;
    }
    const stepDistance = Math.hypot(x - lastRub.x, y - lastRub.y);
    if (stepDistance >= 1.5) {
      const dt = Math.max(8, now - lastRub.t);
      const speed = Math.min(1, stepDistance / dt / 1.4);
      mobileBlindCdSfx.updateCoverRub(speed, surface);
      current.haptics.updateSurfaceFriction(speed, surface);
      lastRub = { x, y, t: now };
    }
  };

  return {
    setInputs(next) {
      inputs = next;
    },

    down(x, y) {
      mobileBlindCdSfx.unlock();
      updateTilt(runtime, x, y);
      const now = performance.now();
      lastRub = { x, y, t: now };
      rubHit = null;
      const handle = runtime.handle;
      if (
        !inputs ||
        inputs.unsealed ||
        !handle ||
        !hitTestBlindCdSealArea(pointerRatio(x, y, handle.size), handle.asset, handle.camera)
      ) {
        return;
      }
      peelDrag = {
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        lastT: now,
        active: false,
        progress: 0,
        snapFired: false,
      };
    },

    move(x, y) {
      updateTilt(runtime, x, y);
      if (!inputs) {
        return;
      }
      const now = performance.now();
      if (peelDrag) {
        movePeel(peelDrag, x, y, now, inputs.haptics);
        return;
      }
      moveRub(x, y, now, inputs);
    },

    up(cancelled) {
      lastRub = null;
      rubHit = null;
      mobileBlindCdSfx.stopCoverRub();
      resetTilt(runtime);
      const drag = peelDrag;
      peelDrag = null;
      if (!inputs) {
        return;
      }
      const { haptics } = inputs;
      if (drag) {
        runtime.handle?.asset.setManualSealPeel(null);
      }
      if (drag && !cancelled && drag.active && drag.progress >= BLIND_CD_PEEL_COMMIT_THRESHOLD) {
        mobileBlindCdSfx.playSealPeelDetach();
        haptics.playSealDetach();
        inputs.onUnseal();
        return;
      }
      mobileBlindCdSfx.stopSealPeel();
      haptics.stopAll();
    },

    tap() {
      if (!inputs) {
        return;
      }
      if (inputs.unsealed) {
        inputs.onOpenDetail();
        return;
      }
      inputs.onUnseal();
    },
  };
}

/** パン（チルト・摩擦・剥がし）とタップを同時に受ける。Web と同じく、12pt より動いたらタップにしない。 */
export function useStageGesture(interaction: StageInteraction) {
  // 描画ループは JS スレッドにあるので、runOnJS で JS スレッドから呼ぶ（既定は UI スレッドの worklet）
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (event) => interaction.down(event.x, event.y),
    onUpdate: (event) => interaction.move(event.x, event.y),
    onFinalize: (event) => interaction.up(event.canceled),
  });
  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 12,
    onDeactivate: (event) => {
      if (!event.canceled) {
        interaction.tap();
      }
    },
  });
  return useSimultaneousGestures(pan, tap);
}

/**
 * ステージ 1 枚分の実行時の状態と指の操作をまとめる。コンポーネントが一度だけ作り、
 * 描画ループ（mountBlindCdScene）とジェスチャーが同じものを使う。
 */
class StageRuntime implements StageRuntimeState {
  readonly anim: StageAnimState;
  handle: SceneHandle | null = null;
  size: StageSize | null = null;
  readonly interaction: StageInteraction;

  constructor(unsealed: boolean, reducedMotion: boolean) {
    this.anim = { unsealed, reducedMotion, tilt: createBlindCdTiltState() };
    this.interaction = createStageInteraction(this);
  }

  /** ステージの大きさを覚え、描画中なら描画サイズとカメラだけを合わせ直す。 */
  resize(width: number, height: number): void {
    if (width <= 0 || height <= 0) {
      return;
    }
    const next = { width, height };
    this.size = next;
    this.handle?.resize(next);
  }

  sync(unsealed: boolean, reducedMotion: boolean): void {
    this.anim.unsealed = unsealed;
    this.anim.reducedMotion = reducedMotion;
    // 開封状態が変わったら、剥がしかけのシールを戻して段階を合わせる
    this.handle?.asset.setManualSealPeel(null);
    this.handle?.asset.setStage(unsealed ? 2 : 0);
  }
}

/**
 * フォーカス中の投稿を DiscoverContext から読み、3D ステージを出す。
 * 投稿が変わったら key で作り直し、前の投稿の 3D 状態を持ち越さない。
 */
export function BlindCdStage() {
  const { focusedPost } = useDiscoverContext().state;
  if (!focusedPost) {
    return null;
  }
  return <FocusedStage key={focusedPost.id} post={focusedPost} />;
}

/**
 * フォーカス中の 1 枚のブラインド CD を、Web と同じ共有アセット（createBlindCDAsset）で実時間 3D 描画するステージ。
 * シールを上へ剥がすかタップで開封し、CD カバー（上）と封筒の感想全体（下）が収まる構図へ滑らかに移る。
 * 3D の 1 枚目が出るまでは、一覧と同じスナップショットを同じ位置と大きさで見せる。
 */
function FocusedStage({ post }: { post: PostView }) {
  const { state, actions } = useDiscoverContext();
  const unsealed = state.focusedUnsealed;
  const onUnseal = actions.unsealFocused;
  const onOpenDetail = actions.openFocusedDetail;
  const canvasRef = useRef<CanvasRef>(null);
  const reducedMotion = useReducedMotion();
  const [size, setSize] = useState<StageSize | null>(null);
  const [status, setStatus] = useState<StageStatus>("loading");
  const [runtime] = useState(() => new StageRuntime(unsealed, reducedMotion));
  const { interaction } = runtime;
  const gesture = useStageGesture(interaction);
  const haptics = useBlindCdHaptics();
  useDeviceTilt((angles) => {
    setBlindCdDeviceAngles(runtime.anim.tilt, angles);
  });
  useEffect(() => {
    interaction.setInputs({ haptics, unsealed, onUnseal, onOpenDetail });
  }, [interaction, haptics, unsealed, onUnseal, onOpenDetail]);

  // 3D ステージが JS スレッドを使う間、一覧のスナップショット撮影を止める
  useEffect(() => {
    setBlindCdSnapshotsPaused(true);
    return () => {
      setBlindCdSnapshotsPaused(false);
      mobileBlindCdSfx.stopCoverRub();
      mobileBlindCdSfx.stopSealPeel();
    };
  }, []);

  useEffect(() => {
    runtime.sync(unsealed, reducedMotion);
  }, [runtime, unsealed, reducedMotion, status]);

  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  // 大きさが変わっても 3D は作り直さず、描画サイズとカメラだけを合わせる
  useEffect(() => {
    runtime.resize(width, height);
  }, [runtime, width, height]);

  const hasSize = width > 0 && height > 0;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasSize) {
      return;
    }
    setStatus("loading");
    return mountBlindCdScene({ canvas, post, runtime, onStatus: setStatus });
  }, [post, runtime, hasSize]);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout;
    if (next.width !== size?.width || next.height !== size?.height) {
      setSize({ width: next.width, height: next.height });
    }
  };

  // 封をした構図はスナップショットと同じカメラなので、同じ大きさで重ねると 3D と継ぎ目なく入れ替わる
  const snapshotUri = unsealed ? null : getCachedBlindCdSnapshot(post.id);
  const snapshotSize = Math.min(width * 0.98, 460);
  const showPlaceholder = status !== "ready" && snapshotUri !== null && size !== null;

  const label = unsealed
    ? "タップして投稿の詳細を開く"
    : "シールを上にドラッグ、またはタップして開封して曲を聴く";

  return (
    <View style={styles.stageWrap}>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.stage}
          onLayout={onLayout}
          accessible
          accessibilityRole="button"
          accessibilityLabel={label}
          onAccessibilityTap={interaction.tap}
        >
          {size ? (
            <Canvas
              ref={canvasRef}
              style={[styles.canvas, status === "ready" ? styles.canvasReady : null]}
            />
          ) : null}
          {showPlaceholder ? (
            // 縦位置は JS で測った高さを使わず、flexbox でステージの中央に置く。
            // 開いた直後にヘッダーの高さが決まってステージが動いても、3D の中心と食い違わない
            <View pointerEvents="none" style={styles.placeholderWrap}>
              <Image
                source={{ uri: snapshotUri }}
                style={{ width: snapshotSize, height: snapshotSize }}
                contentFit="contain"
              />
            </View>
          ) : null}
          {status === "loading" && !showPlaceholder ? (
            <ActivityIndicator style={styles.spinner} color="rgba(245, 240, 234, 0.65)" />
          ) : null}
          {status === "error" ? (
            <Text style={styles.errorCaption}>3D 表示を始められませんでした</Text>
          ) : null}
        </View>
      </GestureDetector>

      {unsealed ? null : (
        <Text style={styles.hintCaption}>シールを上にドラッグ、またはタップで開封</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stageWrap: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  stage: {
    flex: 1,
    width: "100%",
  },
  canvas: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0,
  },
  canvasReady: {
    opacity: 1,
  },
  placeholderWrap: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  spinner: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  errorCaption: {
    position: "absolute",
    alignSelf: "center",
    top: "48%",
    color: "rgba(245, 240, 234, 0.68)",
    ...theme.typography.text.footnote,
  },
  hintCaption: {
    color: "rgba(245, 240, 234, 0.68)",
    ...theme.typography.text.footnote,
    fontWeight: "500",
    letterSpacing: 0.3,
    paddingBottom: 4,
  },
}));
