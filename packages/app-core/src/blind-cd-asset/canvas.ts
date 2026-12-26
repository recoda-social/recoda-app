import type { Texture } from "three";

/** CanvasRenderingContext2D の createLinearGradient / createRadialGradient が返すグラデーション。 */
export interface BlindCdCanvasGradient {
  addColorStop(offset: number, color: string): void;
}

/**
 * CanvasRenderingContext2D の CanvasPattern。共有の描画処理は作らないが、
 * Web の CanvasRenderingContext2D をそのまま BlindCdCanvas2D として渡せるように型だけ受け付ける。
 */
interface BlindCdCanvasPattern {
  setTransform(transform?: unknown): void;
}

type BlindCdPaintStyle = string | BlindCdCanvasGradient | BlindCdCanvasPattern;

/**
 * ブラインド CD のテクスチャを描く 2D キャンバス。CanvasRenderingContext2D のうち、描画処理が使う部分だけを持つ。
 * Web は CanvasRenderingContext2D をそのまま、モバイルは Skia の上に作った実装を渡す。
 * TImage は drawImage に渡す画像の型（Web は HTMLImageElement、モバイルは SkImage）。
 */
export interface BlindCdCanvas2D<TImage> {
  fillStyle: BlindCdPaintStyle;
  strokeStyle: BlindCdPaintStyle;
  lineWidth: number;
  font: string;
  textAlign: "center" | "end" | "left" | "right" | "start";
  textBaseline: "alphabetic" | "bottom" | "hanging" | "ideographic" | "middle" | "top";
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  setLineDash(segments: Array<number>): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { readonly width: number };
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): BlindCdCanvasGradient;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): BlindCdCanvasGradient;
  drawImage(image: TImage, dx: number, dy: number, dw: number, dh: number): void;
}

export type BlindCdDraw<TImage> = (ctx: BlindCdCanvas2D<TImage>) => void;

/** 2D キャンバスに描いた内容を持つ Three.js のテクスチャ。 */
export interface BlindCdCanvasTexture<TImage> {
  readonly texture: Texture;
  /** 前の内容と描画状態を消してから draw で描き直し、テクスチャへ反映する。 */
  redraw(draw: BlindCdDraw<TImage>): void;
  /**
   * 最後に描いた内容がテクスチャに入ると解決する。Web はすぐに解決する。
   * モバイルは描いたピクセルを非同期に読み出すので、読み出し終えるまで待つ。読み出しに失敗しても解決し、前の内容を残す。
   */
  whenReady(): Promise<void>;
}

/**
 * プラットフォームごとの 2D キャンバスからテクスチャを作る。
 * 作ったテクスチャは、Web の CanvasTexture と同じく左上原点の画像として扱えるように揃える
 * （上下の向き、ミップマップ、線形補間）。色空間と異方性フィルタはアセット側で設定する。
 */
export interface BlindCdTextureFactory<TImage> {
  /**
   * scale は、width × height の何倍の画素で描くか（既定は 1）。draw は scale にかかわらず width × height の座標で描く。
   * 対応しない実装は 1 倍で描いてよい。
   */
  create(
    width: number,
    height: number,
    draw: BlindCdDraw<TImage>,
    scale?: number,
  ): BlindCdCanvasTexture<TImage>;
}
