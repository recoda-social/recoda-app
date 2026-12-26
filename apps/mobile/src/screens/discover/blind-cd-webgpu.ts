import { BLIND_CD_TONE_MAPPING_EXPOSURE } from "app-core/blind-cd-asset";
import { createTaggedError, tryFn } from "errore";
import { AlphaType, ColorType, Skia } from "react-native-skia";
import type { SkImage } from "react-native-skia";
import { GPUOffscreenCanvas } from "react-native-webgpu";
import type { RNCanvasContext } from "react-native-webgpu";
import { ACESFilmicToneMapping, SRGBColorSpace, WebGPURenderer } from "three/webgpu";

export class BlindCdRendererError extends createTaggedError({
  name: "BlindCdRendererError",
  message: "ブラインド CD の 3D 描画を始められませんでした",
}) {}

class BlindCdReadbackError extends createTaggedError({
  name: "BlindCdReadbackError",
  message: "ブラインド CD の 3D 描画を読み出せませんでした",
}) {}

/** Web の BlindCdStage と同じ出力（sRGB、ACES Filmic、露出 1.18）にする。 */
function applyBlindCdOutput(renderer: WebGPURenderer): void {
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = BLIND_CD_TONE_MAPPING_EXPOSURE;
}

/**
 * react-native-webgpu の Canvas に描く WebGPURenderer を作る。
 * context.canvas は、Three.js が DOM の canvas に求める寸法と空のイベント API を持つ。
 */
export async function createBlindCdViewRenderer(
  context: RNCanvasContext,
): Promise<WebGPURenderer | BlindCdRendererError> {
  const renderer = tryFn(
    () => new WebGPURenderer({ canvas: context.canvas, context, antialias: true, alpha: true }),
  );
  if (renderer instanceof Error) {
    return new BlindCdRendererError({ cause: renderer });
  }
  applyBlindCdOutput(renderer);
  const initialized = await renderer
    .init()
    .catch((error: unknown) => new BlindCdRendererError({ cause: error }));
  if (initialized instanceof Error) {
    void renderer.dispose();
    return initialized;
  }
  return renderer;
}

/**
 * WebGPURenderer が canvas に使うもの（width・height・getContext）を持つかを確かめる。
 * react-native-webgpu の GPUOffscreenCanvas はこれらを持つが、型としては DOM の canvas を名乗らない。
 */
function isRendererCanvas(value: unknown): value is OffscreenCanvas {
  return (
    typeof value === "object" &&
    value !== null &&
    "width" in value &&
    "height" in value &&
    "getContext" in value
  );
}

export type BlindCdOffscreenRenderer = {
  renderer: WebGPURenderer;
  /** 最後に描いた内容を、Skia の画像として読み出す。 */
  readImage: () => Promise<SkImage | BlindCdReadbackError>;
};

/**
 * 画面に出さないキャンバスに描く WebGPURenderer を作る。一覧のスナップショットを撮るのに使う。
 * 出力の色変換（トーンマッピング）は画面のキャンバスと同じく、キャンバスへ書き出すときにかかる。
 */
export async function createBlindCdOffscreenRenderer(
  width: number,
  height: number,
): Promise<BlindCdOffscreenRenderer | BlindCdRendererError> {
  const canvas = tryFn(() => new GPUOffscreenCanvas(width, height));
  if (canvas instanceof Error) {
    return new BlindCdRendererError({ cause: canvas });
  }
  const context = canvas.getContext("webgpu");
  if (!context || !isRendererCanvas(canvas)) {
    return new BlindCdRendererError();
  }
  // context を渡さないと、WebGPURenderer は canvas.getContext("webgpu") で同じ context を取る
  const renderer = tryFn(() => new WebGPURenderer({ canvas, antialias: true, alpha: true }));
  if (renderer instanceof Error) {
    return new BlindCdRendererError({ cause: renderer });
  }
  applyBlindCdOutput(renderer);
  renderer.setPixelRatio(1);
  const initialized = await renderer
    .init()
    .catch((error: unknown) => new BlindCdRendererError({ cause: error }));
  if (initialized instanceof Error) {
    void renderer.dispose();
    return initialized;
  }
  renderer.setSize(width, height, false);

  const readImage = async (): Promise<SkImage | BlindCdReadbackError> => {
    const device = tryFn(() => context.getDevice());
    const texture = tryFn(() => context.getCurrentTexture());
    if (device instanceof Error) {
      return new BlindCdReadbackError({ cause: device });
    }
    if (texture instanceof Error) {
      return new BlindCdReadbackError({ cause: texture });
    }
    // copyTextureToBuffer は 1 行のバイト数を 256 の倍数に揃える必要がある
    const bytesPerRow = Math.ceil((width * 4) / 256) * 256;
    const buffer = device.createBuffer({
      size: bytesPerRow * height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    const mapped = await buffer
      .mapAsync(GPUMapMode.READ)
      .catch((error: unknown) => new BlindCdReadbackError({ cause: error }));
    if (mapped instanceof Error) {
      buffer.destroy();
      return mapped;
    }
    const bytes = new Uint8Array(buffer.getMappedRange().slice(0));
    buffer.unmap();
    buffer.destroy();

    // iOS のキャンバスは BGRA で、アルファは乗算済みで書き出される
    const colorType = texture.format.startsWith("bgra") ? ColorType.BGRA_8888 : ColorType.RGBA_8888;
    const image = tryFn(() =>
      Skia.Image.MakeRaster(
        { width, height, colorType, alphaType: AlphaType.Premul },
        Skia.Data.fromBytes(bytes),
        bytesPerRow,
      ),
    );
    if (image instanceof Error) {
      return new BlindCdReadbackError({ cause: image });
    }
    return image;
  };

  return { renderer, readImage };
}
