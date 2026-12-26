import { tryFn } from "errore";
import {
  BufferGeometry,
  LinearSRGBColorSpace,
  Material,
  Mesh,
  NoToneMapping,
  PCFShadowMap,
  Texture,
  WebGPURenderer,
} from "three/webgpu";
import type { PerspectiveCamera, Scene } from "three/webgpu";
import { rawColor } from "./color.ts";
import { DeskCanvas } from "./desk-canvas.ts";
import { DESK_LIGHT } from "./studio.ts";

/** 机の場面（desk-scene.ts）と、見本合わせの場面（lab-scene.ts）で共通の、カメラとレンダラー。 */

export type DeskSize = { width: number; height: number };
export type DeskStatus = "loading" | "ready" | "error";

/** カメラから机までの距離。遠くから狭い画角で撮り、端の物の歪みを抑える。 */
const CAMERA_DISTANCE = 10;

/** 画面の幅に、机を visibleWidth（場面の単位）だけ写すときの、写る高さ。 */
export function visibleHeight(size: DeskSize, visibleWidth: number): number {
  return (visibleWidth * size.height) / size.width;
}

/** カメラを机の真上に置き、画面の幅に visibleWidth だけ写す。 */
export function placeCamera(camera: PerspectiveCamera, size: DeskSize, visibleWidth: number): void {
  const height = visibleHeight(size, visibleWidth);
  camera.aspect = size.width / size.height;
  camera.fov = (2 * Math.atan(height / 2 / CAMERA_DISTANCE) * 180) / Math.PI;
  camera.position.set(0, 0, CAMERA_DISTANCE);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

/** DeskCanvas は、three.js が Canvas と context に求めるもの（大きさ・configure・getCurrentTexture）をすべて持つ。 */
function isThreeCanvas(
  value: DeskCanvas,
): value is DeskCanvas & OffscreenCanvas & GPUCanvasContext {
  return value instanceof DeskCanvas;
}

export async function createRenderer(
  canvas: DeskCanvas,
  size: DeskSize,
  pixelRatio: number,
): Promise<WebGPURenderer | Error> {
  const target = isThreeCanvas(canvas) ? { canvas, context: canvas } : {};
  const renderer = tryFn(
    () =>
      new WebGPURenderer({
        ...target,
        antialias: true,
        alpha: true,
      }),
  );
  if (renderer instanceof Error) {
    return renderer;
  }
  // 見本（three.js r128）と同じく、トーンマッピングと sRGB への変換は材質ごとに行う（materials.ts）。
  // レンダラーは書かれた値をそのまま画面に出し、半透明の重ね合わせも表示の値で行う。
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.shadowMap.enabled = true;
  // 影のぼかし方は soft-shadow.ts で決める。ここでは、影の地図を、深さを比べて読める形にする
  renderer.shadowMap.type = PCFShadowMap;
  // 背景は見本の scene.background。カセットの殻が透かして見る背景にもなる
  renderer.setClearColor(rawColor(DESK_LIGHT.backgroundHex), 1);
  const initialized = await renderer.init().catch((error: unknown) => tryFn(() => error));
  if (initialized instanceof Error) {
    void renderer.dispose();
    return initialized;
  }
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(size.width, size.height, false);
  return renderer;
}

/**
 * scene の物のシェーダーを、まとめて組む（組み終えた物は、組み直さない）。
 * three.js の compileAsync は、見えている動きを止めないよう、約 8 ms ごとに次の画面のコマまで休む。
 * 見せる前の準備では、休むだけ見せるのが遅れるので、組んでいるあいだだけ、次のコマを待たずに続けさせる。
 */
export async function compileHidden(
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera,
): Promise<Error | undefined> {
  const { requestAnimationFrame } = globalThis;
  Object.assign(globalThis, {
    requestAnimationFrame: (callback: (now: number) => void) =>
      setTimeout(() => callback(performance.now()), 0),
  });
  const failure = await renderer
    .compileAsync(scene, camera)
    .then(() => undefined)
    .catch((error: unknown) => (error instanceof Error ? error : new Error(String(error))));
  Object.assign(globalThis, { requestAnimationFrame });
  return failure;
}

/** 送った描画を、GPU が全部終えるまで待つ。 */
export async function finishDrawing({ backend }: WebGPURenderer): Promise<void> {
  const device: unknown = "device" in backend ? backend.device : null;
  if (device instanceof GPUDevice) {
    await device.queue.onSubmittedWorkDone().catch(() => undefined);
  }
}

/** 場面の形・材質・テクスチャを捨てる。同じ物を共有していても、一度だけ捨てる。 */
export function disposeScene(scene: Scene): void {
  const disposed = new Set<unknown>();
  const release = (resource: unknown) => {
    if (disposed.has(resource)) {
      return;
    }
    disposed.add(resource);
    if (resource instanceof Texture || resource instanceof BufferGeometry) {
      resource.dispose();
    } else if (resource instanceof Material) {
      for (const value of Object.values(resource)) {
        if (value instanceof Texture) {
          release(value);
        }
      }
      resource.dispose();
    }
  };
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }
    const geometry: unknown = object.geometry;
    const material: unknown = object.material;
    release(geometry);
    for (const entry of Array.isArray(material) ? material : [material]) {
      release(entry);
    }
  });
  release(scene.environment);
  release(scene.background);
  scene.clear();
}
