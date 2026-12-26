import {
  BLIND_CD_TONE_MAPPING_EXPOSURE,
  createBlindCdSnapshotScene,
} from "app-core/blind-cd-asset";
import type { BlindCdSnapshotScene } from "app-core/blind-cd-asset";
import { tryFn } from "errore";
import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer } from "three";
import type { PostView } from "#/lib/posts";
import { domBlindCdTextures, loadImage } from "./blind-cd-dom-textures";
import { postToBlindCDProps } from "./blind-cd-props";

const ENVELOPE_BASE_URL = "/assets/envelope_blank_sticker.jpg";
// Retina（2x〜3x）端末でも感想シート・シールの文字がくっきり見える解像度でスナップショットを生成する
const SNAPSHOT_SIZE = 920;

type SharedRendererRig = {
  renderer: WebGLRenderer;
  snapshot: BlindCdSnapshotScene<HTMLImageElement>;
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
  renderer.toneMappingExposure = BLIND_CD_TONE_MAPPING_EXPOSURE;
  renderer.setPixelRatio(1);
  renderer.setSize(SNAPSHOT_SIZE, SNAPSHOT_SIZE, false);

  // BlindCdStage と同じ共有アセットの封筒と照明で撮る
  const snapshot = createBlindCdSnapshotScene({
    textures: domBlindCdTextures,
    envelopeBaseImage: envBaseImg,
  });
  return { renderer, snapshot };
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
  await rig.snapshot.setProps(postToBlindCDProps(post, null));
  rig.renderer.render(rig.snapshot.scene, rig.snapshot.camera);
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
