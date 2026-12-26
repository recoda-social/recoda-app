import { tryFn } from "errore";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { AlphaType, ColorType, Skia } from "react-native-skia";
import { GlbLoadError, buildGlbModel, neededImages, readChunks } from "./glb.ts";
import type { GlbChunks, GlbSource, LoadedModel, MaterialTuner } from "./glb.ts";
import type { DecodedImage } from "./pixel-texture.ts";

/**
 * 同梱した .glb を読み、埋め込みの画像を展開する（JS スレッドで動かす。expo-asset と Skia を使う）。
 * three.js の物は作らない。組み立ては glb.ts の buildGlbModel が、机のスレッドで行う。
 */

/** Metro に同梱した .glb を expo-asset で端末上のファイルにし、中身のバイト列を読む。 */
async function readAssetBytes(assetModule: number): Promise<ArrayBuffer | GlbLoadError> {
  const asset = tryFn(() => Asset.fromModule(assetModule));
  if (asset instanceof Error) {
    return new GlbLoadError({ reason: "アセットが見つかりません", cause: asset });
  }
  const downloaded = await asset
    .downloadAsync()
    .catch((error: unknown) => new GlbLoadError({ reason: "ダウンロードに失敗", cause: error }));
  if (downloaded instanceof Error) {
    return downloaded;
  }
  const uri = downloaded.localUri ?? downloaded.uri;
  const file = tryFn(() => new File(uri));
  if (file instanceof Error) {
    return new GlbLoadError({ reason: uri, cause: file });
  }
  return file
    .arrayBuffer()
    .catch((error: unknown) => new GlbLoadError({ reason: uri, cause: error }));
}

/** 埋め込まれた JPEG / PNG を Skia で展開し、RGBA（ストレートアルファ）の画素にする。 */
async function decodeImage(bytes: Uint8Array): Promise<DecodedImage | null> {
  // Skia.Data.fromBytes は byteOffset と長さを見ずに、元の ArrayBuffer を丸ごと写す。
  // GLB の中の一部を指す view をそのまま渡すと、先頭（GLB のヘッダー）を画像として読んで失敗するので、
  // 画像の部分だけを自分の ArrayBuffer に写してから渡す
  const data = tryFn(() => Skia.Data.fromBytes(bytes.slice()));
  if (data instanceof Error) {
    return null;
  }
  const image = await Skia.Image.MakeFromEncodedAsync(data).catch(() => null);
  if (!image) {
    return null;
  }
  const width = image.width();
  const height = image.height();
  const pixels = await image
    .readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    })
    .catch(() => null);
  image.dispose();
  if (!(pixels instanceof Uint8Array)) {
    return null;
  }
  // readPixels は新しい配列を返すので、写さずにそのまま使う（写すと、画像 1 枚ぶんの画素を丸ごとコピーする）
  const { buffer } = pixels;
  return {
    pixels:
      buffer instanceof ArrayBuffer
        ? new Uint8Array(buffer, pixels.byteOffset, pixels.byteLength)
        : new Uint8Array(pixels),
    width,
    height,
  };
}

/**
 * 展開済みの画像バイト列を除外し、ジオメトリ（accessors が参照する bufferViews）だけを詰めた
 * コンパクトな ArrayBuffer と chunks を返す。Worklet スレッドへのコピー量を半分以下に減らせる。
 */
function compactGeometry(buffer: ArrayBuffer, chunks: GlbChunks) {
  const { json, binOffset } = chunks;
  const usedViews = new Set<number>();
  for (const accessor of json.accessors) {
    usedViews.add(accessor.bufferView);
  }
  let totalBytes = 0;
  for (const viewIndex of usedViews) {
    const view = json.bufferViews[viewIndex];
    if (view) {
      totalBytes = (totalBytes + 3) & ~3;
      totalBytes += view.byteLength;
    }
  }
  const packed = new ArrayBuffer(totalBytes);
  const dst = new Uint8Array(packed);
  const src = new Uint8Array(buffer);
  const nextViews = json.bufferViews.map((view) => ({ ...view }));
  let cursor = 0;
  for (const viewIndex of usedViews) {
    const view = json.bufferViews[viewIndex];
    const next = nextViews[viewIndex];
    if (!view || !next) {
      continue;
    }
    cursor = (cursor + 3) & ~3;
    const srcStart = binOffset + (view.byteOffset ?? 0);
    dst.set(src.subarray(srcStart, srcStart + view.byteLength), cursor);
    next.byteOffset = cursor;
    cursor += view.byteLength;
  }
  return {
    buffer: packed,
    chunks: {
      json: { ...json, bufferViews: nextViews },
      binOffset: 0,
    },
  };
}

/**
 * 同梱した .glb を読み、埋め込みの画像を展開する。
 * skipTexturesOf の名前の材質（自前のシェーダーに差し替えるもの）が使う画像は展開しない。
 */
export async function readGlbSource(
  assetModule: number,
  skipTexturesOf: ReadonlySet<string> = new Set(),
): Promise<GlbSource | GlbLoadError> {
  const buffer = await readAssetBytes(assetModule);
  if (buffer instanceof Error) {
    return buffer;
  }
  const chunks = readChunks(buffer);
  if (chunks instanceof Error) {
    return chunks;
  }
  const { json, binOffset } = chunks;
  const needed = neededImages(json, skipTexturesOf);
  // 使わない画像は展開しない（展開は 1 枚ずつ画素の配列を作るので重い）
  const images = await Promise.all(
    (json.images ?? []).map((image, index) => {
      const view = json.bufferViews[image.bufferView];
      if (!view || !needed.has(index)) {
        return null;
      }
      return decodeImage(
        new Uint8Array(buffer, binOffset + (view.byteOffset ?? 0), view.byteLength),
      );
    }),
  );
  const compacted = compactGeometry(buffer, chunks);
  return { buffer: compacted.buffer, chunks: compacted.chunks, images };
}

/** 同梱した .glb を読み、JS スレッドで three.js の Group まで組み立てる（見本合わせの画面が使う）。 */
export async function loadGlbModel(
  assetModule: number,
  tune: MaterialTuner,
  skipTexturesOf: ReadonlySet<string> = new Set(),
): Promise<LoadedModel | GlbLoadError> {
  const source = await readGlbSource(assetModule, skipTexturesOf);
  return source instanceof Error ? source : buildGlbModel(source, tune);
}
