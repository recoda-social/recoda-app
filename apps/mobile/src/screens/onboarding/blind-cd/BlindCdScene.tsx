import {
  BLIND_CD_CAMERA_FOV,
  addBlindCdStudioLights,
  createBlindCDAsset,
  createBlindCdTiltState,
  setBlindCdDeviceAngles,
  stepBlindCdTilt,
} from "app-core/blind-cd-asset";
import type { BlindCDAssetInstance, BlindCDProps } from "app-core/blind-cd-asset";
import { createTslCaseMaterials } from "app-core/blind-cd-asset-tsl";
import { tryFn } from "errore";
import { useEffect, useRef, useState } from "react";
import { Image, PixelRatio, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { SkImage } from "react-native-skia";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Canvas, cancelAnimationFrame, requestAnimationFrame } from "react-native-webgpu";
import type { CanvasRef } from "react-native-webgpu";
import { PerspectiveCamera, Scene, Vector3 } from "three/webgpu";
import type { WebGPURenderer } from "three/webgpu";
import { mobileBlindCdSfx } from "@/screens/discover/blind-cd-sfx.ts";
import {
  loadEnvelopeBaseImage,
  loadJacketImage,
  skiaBlindCdTextures,
} from "@/screens/discover/blind-cd-skia-canvas.ts";
import { createStageInteraction, useStageGesture } from "@/screens/discover/blind-cd-stage.tsx";
import type {
  SceneHandle,
  StageAnimState,
  StageInteraction,
  StageRuntimeState,
  StageSize,
} from "@/screens/discover/blind-cd-stage.tsx";
import { createBlindCdViewRenderer } from "@/screens/discover/blind-cd-webgpu.ts";
import { useBlindCdHaptics } from "@/screens/discover/use-blind-cd-haptics.ts";
import { useDeviceTilt } from "@/screens/discover/use-device-tilt.ts";
import coverAsset from "../../../../assets/onboarding/cover-blind-cd.jpg";

type SceneStatus = "loading" | "ready" | "error";

/**
 * オンボーディングで見せる 1 枚。感想はこの画面のために書いたもので、実在の投稿ではない。
 * 開封すると、ジャケット（apps/video の cover-02 と同じ画像）が CD ケースの表に出る。
 */
const SAMPLE_CD: BlindCDProps<SkImage> = {
  catalogNo: "No. 0412",
  duration: "04:12",
  barcodeDigits: "4988004120412",
  title: "風のあと",
  artist: "Aoi Mado",
  reviewer: "@recoda",
  review:
    "アコースティックギターとピアノだけの静かなイントロから始まり、ボーカルは最後まで声を張らずに歌う。サビでも楽器が増えすぎないので、歌詞がよく聞き取れる。休みの日の昼、窓を開けた部屋で小さな音量で聴くのがいちばん合う。",
  jacketImg: null,
};

/** 封筒の幅と高さの半分、CD ケースの高さの半分（ワールド単位。app-core のアセットと同じ）。 */
const ENVELOPE_HALF_WIDTH = 1.8;
const ENVELOPE_HALF_HEIGHT = 1.74;
const CASE_HALF_HEIGHT = 1.425;
/** 封緘シールが封筒の上端からはみ出す高さ。 */
const SEAL_OVERHANG = 0.12;
/** 枠の周りに空ける余白。指で傾けたときに角が切れないだけ取る。 */
const FRAME_PADDING = 0.16;
const TAN_HALF_FOV = Math.tan(((BLIND_CD_CAMERA_FOV / 2) * Math.PI) / 180);

/** カメラを置く高さ（y）と、封筒からの距離（z）。 */
type CameraFrame = { y: number; z: number };

/** 透過ネイティブヘッダー（約 44pt）＋余白ぶんを空けて封筒を収める。Canvas 自体は画面上端まで伸ばし、引き抜いた CD がヘッダー裏へ抜けるようにする。 */
function applyCameraViewport(camera: PerspectiveCamera, size: StageSize, topInset: number) {
  camera.aspect = size.width / Math.max(1, size.height);
  if (topInset > 0) {
    camera.setViewOffset(size.width, size.height, 0, -topInset / 2, size.width, size.height);
  } else {
    camera.clearViewOffset();
  }
  camera.updateProjectionMatrix();
}

/**
 * 封筒と CD ケースのいまの位置から、両方がちょうど収まるカメラの高さと距離を求める。
 * 開封の途中で CD ケースを高く引き抜くあいだは少し引き、手前に下ろすと寄る。
 */
function frameCamera(
  asset: BlindCDAssetInstance<SkImage>,
  size: StageSize,
  topInset: number,
): CameraFrame {
  const env = asset.envelopeGroup.position;
  const box = asset.jewelCaseGroup.position;
  const top = Math.max(env.y + ENVELOPE_HALF_HEIGHT + SEAL_OVERHANG, box.y + CASE_HALF_HEIGHT);
  const bottom = Math.min(env.y - ENVELOPE_HALF_HEIGHT, box.y - CASE_HALF_HEIGHT);
  const frameHeight = top - bottom + FRAME_PADDING * 2;
  const frameWidth = ENVELOPE_HALF_WIDTH * 2 + FRAME_PADDING * 2;
  const height = Math.max(1, size.height);
  const usableHeight = Math.max(1, height - topInset);
  const heightRatio = usableHeight / height;
  const aspect = Math.max(0.3, size.width / height);
  const distance = Math.max(
    frameHeight / (2 * TAN_HALF_FOV * heightRatio),
    frameWidth / (2 * TAN_HALF_FOV * aspect),
  );
  // 手前にあるもの（封筒のふくらみか、前に回した CD ケースの表）から測る
  const nearest = Math.max(0.23, box.z + 0.12);
  return { y: (top + bottom) / 2, z: nearest + distance };
}

/**
 * 触られていないあいだ、封緘シールを端から斜めに少しだけめくって戻し、剥がせることを見せる動き。
 * めくる量は開封が決まる量（BLIND_CD_PEEL_COMMIT_THRESHOLD = 0.42）より十分小さくする。
 */
const SEAL_TEASER = {
  /** 絵が出てから最初にめくるまでの時間。 */
  firstDelayMs: 1200,
  /** めくり終えてから（または指を離してから）次にめくるまでの時間。 */
  intervalMs: 3600,
  liftMs: 620,
  holdMs: 240,
  settleMs: 760,
  /** いちばんめくれたときの剥がし量（0〜1）。 */
  peak: 0.24,
  /** 斜めに引く向きの強さ（-1〜1）。回ごとに左右を入れ替える。 */
  bias: 0.75,
};

/** めくり始めてからの時間に対する剥がし量。めくり終えたら null。 */
function sealTeaserProgress(elapsedMs: number): number | null {
  const { liftMs, holdMs, settleMs, peak } = SEAL_TEASER;
  if (elapsedMs < liftMs) {
    const t = elapsedMs / liftMs;
    return peak * (1 - (1 - t) ** 3);
  }
  if (elapsedMs < liftMs + holdMs) {
    return peak;
  }
  const t = (elapsedMs - liftMs - holdMs) / settleMs;
  if (t >= 1) {
    return null;
  }
  const eased = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  return peak * (1 - eased);
}

type SealTeaser = {
  step: (now: number, asset: BlindCDAssetInstance<SkImage>, anim: StageAnimState) => void;
};

/**
 * 描画ループから毎フレーム呼び、間をあけてシールをめくる。指が触れたら、その場でめくるのをやめて
 * シールを戻し（指で剥がしているなら、そちらの動きに任せる）、指を離してから間をあけて再開する。
 * 開封したあとと、動きを減らす設定のときは何もしない。
 */
function createSealTeaser(startMs: number): SealTeaser {
  let nextAt = startMs + SEAL_TEASER.firstDelayMs;
  let playingSince: number | null = null;
  let side = 1;

  const stop = (now: number, asset: BlindCDAssetInstance<SkImage>) => {
    if (playingSince !== null) {
      asset.setManualSealPeel(null);
      playingSince = null;
      side = -side;
    }
    nextAt = now + SEAL_TEASER.intervalMs;
  };

  return {
    step(now, asset, anim) {
      if (anim.unsealed || anim.reducedMotion || anim.tilt.touching) {
        stop(now, asset);
        return;
      }
      if (playingSince === null) {
        if (now < nextAt) {
          return;
        }
        playingSince = now;
      }
      const progress = sealTeaserProgress(now - playingSince);
      if (progress === null) {
        stop(now, asset);
        return;
      }
      asset.setManualSealPeel(progress, SEAL_TEASER.bias * side);
    },
  };
}

class OnboardingStageRuntime implements StageRuntimeState {
  readonly anim: StageAnimState;
  handle: SceneHandle | null = null;
  size: StageSize | null = null;
  readonly interaction: StageInteraction;

  constructor(reducedMotion: boolean) {
    this.anim = { unsealed: false, reducedMotion, tilt: createBlindCdTiltState() };
    this.interaction = createStageInteraction(this);
  }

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
    this.handle?.asset.setManualSealPeel(null);
    this.handle?.asset.setStage(unsealed ? 2 : 0);
  }
}

/**
 * 封緘シールの上端が、キャンバスの上から何 px にあるか。カメラが動くあいだも追えるよう、毎フレーム測る。
 * シールは封筒の上端の中央にあり、封筒の前面のふくらみ（z ≈ 0.2）に貼ってある。
 */
function measureSealTop(
  asset: BlindCDAssetInstance<SkImage>,
  camera: PerspectiveCamera,
  size: StageSize,
  point: Vector3,
): number {
  const env = asset.envelopeGroup.position;
  point.set(env.x, env.y + ENVELOPE_HALF_HEIGHT + SEAL_OVERHANG, env.z + 0.2).project(camera);
  return ((1 - point.y) / 2) * size.height;
}

/** 見本の CD の封筒画像を読み込み、開封後に CD ケースを封筒の手前へ出すアセットを作る。ジャケットは表示後に読み込む。 */
async function createSampleAsset(): Promise<BlindCDAssetInstance<SkImage> | Error> {
  const envelopeBaseImage = await loadEnvelopeBaseImage();
  return tryFn(() =>
    createBlindCDAsset({
      textures: skiaBlindCdTextures,
      envelopeBaseImage,
      props: SAMPLE_CD,
      createCaseMaterials: createTslCaseMaterials,
      unsealLayout: "front",
      // 封筒を画面の幅いっぱいに見せるので、感想の文字は 2 倍の画素で描く
      reviewTextureScale: 2,
    }),
  );
}

function mountScene({
  canvas,
  runtime,
  topInset,
  onStatus,
  onSealTop,
}: {
  canvas: CanvasRef;
  runtime: OnboardingStageRuntime;
  /** 透過ネイティブヘッダーの高さ（px）。封筒はこの下に収め、引き抜いた CD だけ上へ抜ける。 */
  topInset: number;
  onStatus: (status: SceneStatus) => void;
  /** 封緘シールの上端の位置（キャンバスの上からの px）が変わったときに呼ぶ。 */
  onSealTop: (top: number) => void;
}): () => void {
  const initialSize = runtime.size;
  if (!initialSize) {
    return () => undefined;
  }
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
    // 3D は 1 つだけなので、3 倍の画面でも画面の画素のまま描く（2 倍で描いて引き伸ばすと文字がにじむ）
    const dpr = Math.min(PixelRatio.get(), 3);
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

    const createdAsset = await createSampleAsset();
    if (cancelled) {
      if (!(createdAsset instanceof Error)) {
        createdAsset.dispose();
      }
      return;
    }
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
    const camera = new PerspectiveCamera(BLIND_CD_CAMERA_FOV, size.width / size.height, 0.5, 80);
    // ケースを封筒の手前・正面に置くので、正面のランプはふたに光の点として映る。外す
    addBlindCdStudioLights(scene, { lamp: false });
    scene.add(asset.root);
    const placeCamera = (blend: number) => {
      if (!asset) {
        return;
      }
      const target = frameCamera(asset, size, topInset);
      camera.position.y += (target.y - camera.position.y) * blend;
      camera.position.z += (target.z - camera.position.z) * blend;
    };
    placeCamera(1);
    applyCameraViewport(camera, size, topInset);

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
        applyCameraViewport(camera, next, topInset);
      },
    };
    runtime.handle = handle;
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
    placeCamera(1);
    // まず封筒の 1 枚目を最速で画面に出し、シェーダーのウォームアップとジャケット読込は直後に裏で行う
    asset.renderWithRefraction(renderer, scene, camera);
    context.present();
    const sealPoint = new Vector3();
    let sealTop = measureSealTop(asset, camera, size, sealPoint);
    onSealTop(sealTop);
    onStatus("ready");

    void loadJacketImage(Image.resolveAssetSource(coverAsset)?.uri).then((jacketImg) => {
      if (!cancelled && asset && jacketImg) {
        asset.updateProps({ jacketImg });
      }
    });

    let warmedUp = false;
    const mountStart = performance.now();
    let lastTime = mountStart;
    const teaser = createSealTeaser(mountStart);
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
      stepBlindCdTilt(asset.root, st.tilt, dt, st.reducedMotion);
      teaser.step(now, asset, st);
      asset.update(dt);
      placeCamera(st.reducedMotion ? 1 : 1 - Math.exp(-dt * 5));
      const nextSealTop = measureSealTop(asset, camera, size, sealPoint);
      if (Math.abs(nextSealTop - sealTop) > 0.5) {
        sealTop = nextSealTop;
        onSealTop(sealTop);
      }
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

/**
 * オンボーディングの 2 ページ目の 3D。封をしたブラインド CD を、シールを上へ剥がして（またはタップで）開ける。
 * 開けると CD ケースを真上へ引き抜き、封筒の手前に回して、感想が見えるぎりぎりの高さに下ろす。
 * 3D が出せない端末では、何も描かずに案内の文字だけを残す。
 */
function BlindCdSceneInner({ topInset = 0 }: { topInset?: number }) {
  const canvasRef = useRef<CanvasRef>(null);
  const reducedMotion = useReducedMotion();
  const [size, setSize] = useState<StageSize | null>(null);
  const [status, setStatus] = useState<SceneStatus>("loading");
  const [unsealed, setUnsealed] = useState(false);
  const [runtime] = useState(() => new OnboardingStageRuntime(reducedMotion));
  const { interaction } = runtime;
  const gesture = useStageGesture(interaction);
  const haptics = useBlindCdHaptics();
  useDeviceTilt((angles) => {
    setBlindCdDeviceAngles(runtime.anim.tilt, angles);
  });

  useEffect(() => {
    interaction.setInputs({
      haptics,
      unsealed,
      onUnseal: () => setUnsealed(true),
      onOpenDetail: () => undefined,
    });
  }, [interaction, haptics, unsealed]);

  useEffect(
    () => () => {
      mobileBlindCdSfx.stopCoverRub();
      mobileBlindCdSfx.stopSealPeel();
    },
    [],
  );

  useEffect(() => {
    runtime.sync(unsealed, reducedMotion);
  }, [runtime, unsealed, reducedMotion, status]);

  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  useEffect(() => {
    runtime.resize(width, height);
  }, [runtime, width, height]);

  /** 封緘シールの上端（キャンバスの上からの px）。測れるまでは -1。 */
  const sealTop = useSharedValue(-1);
  const hasSize = width > 0 && height > 0;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasSize) {
      return;
    }
    setStatus("loading");
    return mountScene({
      canvas,
      runtime,
      topInset,
      onStatus: setStatus,
      onSealTop: (top) => sealTop.set(top),
    });
  }, [runtime, hasSize, sealTop, topInset]);

  // Canvas は作り直さずに、出来上がった絵だけをフェードで見せる
  const opacity = useSharedValue(0);
  const fadeStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  useEffect(() => {
    opacity.set(status === "ready" ? withTiming(1, { duration: reducedMotion ? 0 : 360 }) : 0);
  }, [opacity, reducedMotion, status]);

  // 案内の文字は、封緘シールの上端から上の帯に置き、帯の下端（シールのすぐ上）に寄せる
  const hintOpacity = useSharedValue(1);
  const hintStyle = useAnimatedStyle(() => ({
    opacity: sealTop.value > 0 ? hintOpacity.value : 0,
    height: Math.max(0, sealTop.value),
  }));
  useEffect(() => {
    const visible = status === "ready" && !unsealed;
    hintOpacity.set(withTiming(visible ? 1 : 0, { duration: reducedMotion ? 0 : 200 }));
  }, [hintOpacity, reducedMotion, status, unsealed]);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout;
    if (next.width !== size?.width || next.height !== size?.height) {
      setSize({ width: next.width, height: next.height });
    }
  };

  const label = unsealed
    ? "開封したブラインド CD。CD ケースの下に感想が見えています"
    : "シールを上にドラッグ、またはタップしてブラインド CD を開封";

  return (
    <View style={styles.wrap}>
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
            <Animated.View style={[styles.fill, fadeStyle]}>
              <Canvas ref={canvasRef} style={styles.fill} />
            </Animated.View>
          ) : null}
          <Animated.View style={[styles.hintBand, hintStyle]} pointerEvents="none">
            <Text style={styles.hint}>シールを上にはがして開封</Text>
          </Animated.View>
        </View>
      </GestureDetector>
    </View>
  );
}

const BlindCdSceneWithInset = withUnistyles(BlindCdSceneInner, (theme, rt) => ({
  topInset: rt.insets.top + 44 + theme.space.px8,
}));

export function BlindCdScene() {
  return <BlindCdSceneWithInset />;
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    flex: 1,
    // 3D は画面の左右いっぱいに描く（文字とボタンの余白の外まで）
    marginHorizontal: -theme.space.px24,
  },
  stage: {
    flex: 1,
  },
  fill: {
    flex: 1,
  },
  hintBand: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    justifyContent: "flex-end",
    paddingBottom: theme.space.px8,
  },
  // 操作の案内なので、見出しの下の説明（#6b6f76）と同じ濃さで、読み飛ばされない大きさにする
  hint: {
    color: "#6b6f76",
    ...theme.typography.text.subheadline,
    fontWeight: "600",
    textAlign: "center",
  },
}));
