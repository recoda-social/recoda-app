import { tryFn } from "errore";
import {
  ACESFilmicToneMapping,
  BackSide,
  DirectionalLight,
  FrontSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import type { PostView } from "#/lib/posts";
import { postToBlindCDProps } from "./blind-cd-props";
import {
  createPillowyEnvelopeGeometry,
  loadImage,
  makeEnvelopeFrontTexture,
  makeSealStickerTexture,
  updateSealGeometry,
} from "./blindCd/createBlindCDAsset";

const ENVELOPE_BASE_URL = "/assets/envelope_blank_sticker.jpg";
// Retina（2x〜3x）端末でも感想シート・シールの文字がくっきり見える解像度でスナップショットを生成する
const SNAPSHOT_SIZE = 920;

type SharedRendererRig = {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  envFrontMat: MeshStandardMaterial;
  sealFrontMat: MeshStandardMaterial;
  envBaseImg: HTMLImageElement | null;
};

let rigPromise: Promise<SharedRendererRig | null> | null = null;
const snapshotCache = new Map<string, string>();
const inFlightCache = new Map<string, Promise<string | null>>();

type QueueItem = {
  post: PostView;
  priority: "high" | "low";
  resolve: (url: string | null) => void;
};

const pendingQueue: Array<QueueItem> = [];
let draining = false;

async function createSharedRig(): Promise<SharedRendererRig | null> {
  const renderer = tryFn(
    () =>
      new WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      }),
  );
  if (renderer instanceof Error) {
    return null;
  }

  const envBaseImg = await loadImage(ENVELOPE_BASE_URL);

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setPixelRatio(1);
  renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false);

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.5, 60);
  camera.position.set(0, 0.06, 5.8);

  // BlindCdStage と同じ柔らかなギャラリー調スタジオ照明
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

  const root = new Group();
  root.rotation.set(0, 0, 0);

  const envW = 3.6;
  const envH = 3.48;
  const envFrontMat = new MeshStandardMaterial({
    roughness: 0.96,
    metalness: 0,
    side: FrontSide,
  });
  const envInnerMat = new MeshStandardMaterial({
    color: 0x3f_24_25,
    roughness: 0.96,
    metalness: 0,
    side: BackSide,
  });

  const frontGeom = createPillowyEnvelopeGeometry(envW, envH, 1);
  const backGeom = createPillowyEnvelopeGeometry(envW, envH, -1);
  root.add(
    new Mesh(frontGeom, envFrontMat),
    new Mesh(frontGeom, envInnerMat),
    new Mesh(backGeom, envInnerMat),
  );

  const sealGeom = new PlaneGeometry(0.48, 1.0, 4, 36);
  updateSealGeometry(sealGeom, 0, envH);
  const sealFrontMat = new MeshStandardMaterial({
    roughness: 0.78,
    metalness: 0.02,
    side: FrontSide,
  });
  const sealGlueMat = new MeshStandardMaterial({
    color: 0xe6_dc_c8,
    roughness: 0.55,
    metalness: 0.05,
    side: BackSide,
  });
  root.add(new Mesh(sealGeom, sealFrontMat), new Mesh(sealGeom, sealGlueMat));

  scene.add(root);
  return { renderer, scene, camera, envFrontMat, sealFrontMat, envBaseImg };
}

function getSharedRig(): Promise<SharedRendererRig | null> {
  rigPromise ??= createSharedRig().then((rig) => {
    if (!rig) {
      rigPromise = null;
    }
    return rig;
  });
  return rigPromise;
}

function canvasToObjectUrl(canvas: HTMLCanvasElement): Promise<string | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(URL.createObjectURL(blob));
          return;
        }
        canvas.toBlob((fallback) => {
          resolve(fallback ? URL.createObjectURL(fallback) : null);
        }, "image/png");
      },
      "image/webp",
      0.9,
    );
  });
}

function yieldTick(lowPriority: boolean): Promise<void> {
  return new Promise((resolve) => {
    if (lowPriority) {
      window.setTimeout(resolve, 16);
    } else {
      window.setTimeout(resolve, 0);
    }
  });
}

async function renderOne(rig: SharedRendererRig, post: PostView): Promise<string | null> {
  const cdProps = postToBlindCDProps(post, null);
  const maxAniso = Math.min(4, rig.renderer.capabilities.getMaxAnisotropy());
  const nextEnvTex = makeEnvelopeFrontTexture(rig.envBaseImg, cdProps);
  nextEnvTex.anisotropy = maxAniso;
  const nextSealTex = makeSealStickerTexture(cdProps);
  nextSealTex.anisotropy = maxAniso;

  if (rig.envFrontMat.map) {
    rig.envFrontMat.map.dispose();
  }
  rig.envFrontMat.map = nextEnvTex;
  rig.envFrontMat.needsUpdate = true;

  if (rig.sealFrontMat.map) {
    rig.sealFrontMat.map.dispose();
  }
  rig.sealFrontMat.map = nextSealTex;
  rig.sealFrontMat.needsUpdate = true;

  rig.renderer.render(rig.scene, rig.camera);
  return canvasToObjectUrl(rig.renderer.domElement);
}

async function drainQueue() {
  if (draining) {
    return;
  }
  draining = true;
  const rig = await getSharedRig();

  while (pendingQueue.length > 0) {
    const item = pendingQueue.shift();
    if (!item) {
      break;
    }
    const cached = snapshotCache.get(item.post.id);
    if (cached) {
      inFlightCache.delete(item.post.id);
      item.resolve(cached);
      continue;
    }
    if (!rig) {
      inFlightCache.delete(item.post.id);
      item.resolve(null);
      continue;
    }
    await yieldTick(item.priority === "low");
    const url = await renderOne(rig, item.post);
    if (url) {
      snapshotCache.set(item.post.id, url);
    }
    inFlightCache.delete(item.post.id);
    item.resolve(url);
  }

  draining = false;
}

/** すでに描画済みのスナップショット URL を同期的に返す。 */
export function getCachedBlindCdSnapshot(postId: string): string | null {
  return snapshotCache.get(postId) ?? null;
}

/**
 * 単一の共有 WebGL コンテキストで封印状態の 3D ブラインド CD を描画しキャッシュする。
 * priority="high"（表示中のカード）はバックグラウンド先読みより先に処理される。
 */
export function renderBlindCdSnapshot(
  post: PostView,
  priority: "high" | "low" = "high",
): Promise<string | null> {
  const cached = snapshotCache.get(post.id);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inFlightCache.get(post.id);
  if (existing) {
    // すでに low でキューに入っていたら high へ昇格させる
    if (priority === "high") {
      const idx = pendingQueue.findIndex((q) => q.post.id === post.id);
      if (idx > 0) {
        const [found] = pendingQueue.splice(idx, 1);
        if (found) {
          found.priority = "high";
          pendingQueue.unshift(found);
        }
      }
    }
    return existing;
  }

  const job = new Promise<string | null>((resolve) => {
    const entry: QueueItem = { post, priority, resolve };
    if (priority === "high") {
      pendingQueue.unshift(entry);
    } else {
      pendingQueue.push(entry);
    }
    void drainQueue();
  });

  inFlightCache.set(post.id, job);
  return job;
}

/** 取得済みの投稿一覧をスクロール前にバックグラウンドで先読みレンダリングしておく。 */
export function prewarmBlindCdSnapshots(posts: ReadonlyArray<PostView>) {
  for (const post of posts) {
    if (!snapshotCache.has(post.id) && !inFlightCache.has(post.id)) {
      void renderBlindCdSnapshot(post, "low");
    }
  }
}
