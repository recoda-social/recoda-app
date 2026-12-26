import type { PostView } from "app-core";
import { postToBlindCDMetadata } from "app-core/blind-cd";
import type { BlindCDMetadata } from "app-core/blind-cd";
import { createBlindCdSnapshotScene, metadataToBlindCDProps } from "app-core/blind-cd-asset";
import type { BlindCdSnapshotScene } from "app-core/blind-cd-asset";
import { useEffect, useSyncExternalStore } from "react";
import { ImageFormat } from "react-native-skia";
import type { SkImage } from "react-native-skia";
import { loadEnvelopeBaseImage, skiaBlindCdTextures } from "./blind-cd-skia-canvas.ts";
import { createBlindCdOffscreenRenderer } from "./blind-cd-webgpu.ts";
import type { BlindCdOffscreenRenderer } from "./blind-cd-webgpu.ts";

/** Web の blind-cd-snapshot.ts と同じ解像度。3x の端末でも感想とシールの文字が潰れない。 */
const SNAPSHOT_SIZE = 920;
/** 覚えておくスナップショットの数。WebP の data URI 1 枚はおよそ 100〜200 KB。 */
const MAX_CACHED = 48;

type SnapshotRig = {
  target: BlindCdOffscreenRenderer;
  snapshot: BlindCdSnapshotScene<SkImage>;
};

type Priority = "high" | "low";

/** 撮る 1 枚。key でキャッシュする（投稿の ID）。 */
type SnapshotRequest = { key: string; metadata: BlindCDMetadata };

let rigPromise: Promise<SnapshotRig | null> | null = null;
const snapshotCache = new Map<string, string>();
const listeners = new Set<() => void>();
const pendingQueue: Array<SnapshotRequest & { priority: Priority }> = [];
let draining = false;
let paused = false;

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function remember(key: string, uri: string): void {
  snapshotCache.delete(key);
  snapshotCache.set(key, uri);
  while (snapshotCache.size > MAX_CACHED) {
    const oldest = snapshotCache.keys().next();
    if (oldest.done) {
      break;
    }
    snapshotCache.delete(oldest.value);
  }
  notify();
}

async function createRig(): Promise<SnapshotRig | null> {
  const target = await createBlindCdOffscreenRenderer(SNAPSHOT_SIZE, SNAPSHOT_SIZE);
  // WebGPU が使えない端末では撮らず、カードは 2D の封筒のまま見せる
  if (target instanceof Error) {
    return null;
  }
  const envelopeBaseImage = await loadEnvelopeBaseImage();
  // BlindCdStage と同じ共有アセットの封筒と照明で撮る
  const snapshot = createBlindCdSnapshotScene({
    textures: skiaBlindCdTextures,
    envelopeBaseImage,
  });
  return { target, snapshot };
}

async function renderOne(rig: SnapshotRig, metadata: BlindCDMetadata): Promise<string | null> {
  await rig.snapshot.setProps(metadataToBlindCDProps(metadata));
  rig.target.renderer.render(rig.snapshot.scene, rig.snapshot.camera);
  const image = await rig.target.readImage();
  if (image instanceof Error) {
    return null;
  }
  const base64 = await image
    .encodeToBase64(ImageFormat.WEBP, 90)
    .catch((error: unknown) => new Error("WebP encode failed", { cause: error }));
  image.dispose();
  if (base64 instanceof Error) {
    return null;
  }
  return "data:image/webp;base64," + base64;
}

function nextFrame(priority: Priority): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, priority === "low" ? 16 : 0);
  });
}

async function drainQueue(): Promise<void> {
  if (draining) {
    return;
  }
  draining = true;
  rigPromise ??= createRig();
  const rig = await rigPromise;

  while (!paused) {
    const item = pendingQueue.shift();
    if (!item) {
      break;
    }
    if (!rig) {
      continue;
    }
    if (snapshotCache.has(item.key)) {
      continue;
    }
    await nextFrame(item.priority);
    const uri = await renderOne(rig, item.metadata);
    if (uri) {
      remember(item.key, uri);
    }
  }

  draining = false;
}

/** すでに撮ったスナップショット（WebP の data URI）を返す。 */
export function getCachedBlindCdSnapshot(postId: string): string | null {
  return snapshotCache.get(postId) ?? null;
}

/**
 * 封をした状態の 3D ブラインド CD を、共有の画面外 WebGPU キャンバスで撮ってキャッシュする。
 * priority="high"（表示中のカード）は、先読み（low）より先に撮る。
 */
function requestBlindCdSnapshot(request: SnapshotRequest, priority: Priority = "high"): void {
  if (snapshotCache.has(request.key)) {
    return;
  }
  const index = pendingQueue.findIndex((item) => item.key === request.key);
  if (index !== -1) {
    const [found] = pendingQueue.splice(index, 1);
    if (found && priority === "high") {
      found.priority = "high";
      pendingQueue.unshift(found);
    } else if (found) {
      pendingQueue.splice(index, 0, found);
    }
  } else if (priority === "high") {
    pendingQueue.unshift({ ...request, priority });
  } else {
    pendingQueue.push({ ...request, priority });
  }
  void drainQueue();
}

/**
 * フォーカス中の 3D ステージが JS スレッドを使う間、撮影を止める。
 * 止めている間に頼まれた分はキューに残し、再開したら続きから撮る。
 */
export function setBlindCdSnapshotsPaused(next: boolean): void {
  paused = next;
  if (!paused) {
    void drainQueue();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 投稿のスナップショットを返す。まだ無ければ撮るよう頼み、撮れたら描き直す。 */
export function useBlindCdSnapshot(post: PostView): string | null {
  const uri = useSyncExternalStore(subscribe, () => snapshotCache.get(post.id) ?? null);
  useEffect(() => {
    requestBlindCdSnapshot({ key: post.id, metadata: postToBlindCDMetadata(post) }, "high");
  }, [post]);
  return uri;
}
