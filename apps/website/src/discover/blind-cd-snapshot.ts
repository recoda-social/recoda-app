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
const SNAPSHOT_SIZE = 720;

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
let renderQueue: Promise<unknown> = Promise.resolve();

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
  renderer.toneMappingExposure = 0.98;
  renderer.setPixelRatio(1);
  renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false);

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.5, 60);
  camera.position.set(0, 0.08, 6.7);

  scene.add(new HemisphereLight(0xff_f6_ea, 0x26_22_28, 0.85));
  const keyLight = new DirectionalLight(0xff_f4_e4, 1.05);
  keyLight.position.set(4.5, 5.5, 6.5);
  scene.add(keyLight);
  const rimLight = new DirectionalLight(0x9b_c8_ff, 0.72);
  rimLight.position.set(-5.0, 2.5, -5.0);
  scene.add(rimLight);
  const backLight = new DirectionalLight(0xff_d7_b5, 0.58);
  backLight.position.set(2.5, -3.0, -6.0);
  scene.add(backLight);

  const root = new Group();
  root.rotation.set(0.04, -0.14, 0);

  const envW = 3.6;
  const envH = 3.48;
  const envFrontMat = new MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0.02,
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
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(null);
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, "image/png");
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

/** すでに描画済みのスナップショット URL を同期的に返す。 */
export function getCachedBlindCdSnapshot(postId: string): string | null {
  return snapshotCache.get(postId) ?? null;
}

/**
 * 単一の共有 WebGL コンテキストで封印状態の 3D ブラインド CD を 1 枚だけ描画し、
 * Blob URL としてキャッシュする。スクロール中の WebGL コンテキスト生成・破棄をゼロにする。
 */
export function renderBlindCdSnapshot(post: PostView): Promise<string | null> {
  const cached = snapshotCache.get(post.id);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inFlightCache.get(post.id);
  if (existing) {
    return existing;
  }

  const job = renderQueue.then(async () => {
    const again = snapshotCache.get(post.id);
    if (again) {
      return again;
    }
    const rig = await getSharedRig();
    if (!rig) {
      return null;
    }
    // 1 フレーム譲ってから描画し、タッチスクロールをブロックしないようにする
    await nextFrame();

    const cdProps = postToBlindCDProps(post, null);
    const nextEnvTex = makeEnvelopeFrontTexture(rig.envBaseImg, cdProps);
    const nextSealTex = makeSealStickerTexture(cdProps);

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
    const url = await canvasToObjectUrl(rig.renderer.domElement);
    if (url) {
      snapshotCache.set(post.id, url);
    }
    inFlightCache.delete(post.id);
    return url;
  });

  renderQueue = job.catch(() => null);
  inFlightCache.set(post.id, job);
  return job;
}
