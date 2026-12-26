import type { BlindCdTextureFactory } from "app-core/blind-cd-asset";
import { CanvasTexture } from "three";

/** 画像を読み込む。読み込めなければ null を返す。 */
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

/**
 * ブラインド CD のテクスチャを DOM の canvas に描き、CanvasTexture にする。
 * 描き直すときは canvas の幅を設定し直して、内容と描画状態を消してから描く。
 */
export const domBlindCdTextures: BlindCdTextureFactory<HTMLImageElement> = {
  create(width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const texture = new CanvasTexture(canvas);
    let drawn = false;
    const redraw = (next: typeof draw) => {
      if (!ctx) {
        return;
      }
      if (drawn) {
        canvas.width = width;
      }
      drawn = true;
      next(ctx);
      texture.needsUpdate = true;
    };
    redraw(draw);
    return { texture, redraw, whenReady: () => Promise.resolve() };
  },
};
