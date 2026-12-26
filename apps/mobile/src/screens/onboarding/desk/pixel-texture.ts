import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three/webgpu";

/** 展開した画像（RGBA、ストレートアルファ、上の行から）。 */
export type DecodedImage = { pixels: Uint8Array<ArrayBuffer>; width: number; height: number };

/** 画素からテクスチャを作る。小さく映っても細かい筋がつぶれないよう、ミップマップと異方性フィルタを使う。 */
export function pixelTexture(
  { pixels, width, height }: DecodedImage,
  colorSpace: string,
  anisotropy = 1,
): DataTexture {
  const texture = new DataTexture(pixels, width, height);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = anisotropy;
  texture.colorSpace = colorSpace;
  texture.needsUpdate = true;
  return texture;
}
