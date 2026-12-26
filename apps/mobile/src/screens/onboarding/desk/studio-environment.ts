import type { DecodedImage } from "./pixel-texture.ts";

const ENV_WIDTH = 512;
const ENV_HEIGHT = 256;

type Rgb = readonly [number, number, number];

const GRADIENT_STOPS: ReadonlyArray<{ at: number; color: Rgb }> = [
  { at: 0, color: [0xf2, 0xf0, 0xea] },
  { at: 0.4, color: [0xb8, 0xb6, 0xae] },
  { at: 0.55, color: [0x78, 0x76, 0x70] },
  { at: 0.75, color: [0xda, 0xd6, 0xcc] },
  { at: 1, color: [0xf0, 0xed, 0xe6] },
];

const RECTS: ReadonlyArray<{ x: number; y: number; w: number; h: number; color: Rgb }> = [
  { x: 36, y: 16, w: 175, h: 76, color: [0xff, 0xff, 0xff] },
  { x: 310, y: 26, w: 145, h: 60, color: [0xff, 0xff, 0xff] },
  { x: 218, y: 20, w: 42, h: 92, color: [0x22, 0x24, 0x2a] },
];

/** 縦のグラデーションの、上から t（0〜1）の色。 */
function gradientAt(t: number): Rgb {
  const index = Math.max(
    1,
    GRADIENT_STOPS.findIndex(({ at }) => t <= at),
  );
  const low = GRADIENT_STOPS[index - 1];
  const high = GRADIENT_STOPS[index];
  if (!low || !high) {
    return [0, 0, 0];
  }
  const u = (t - low.at) / (high.at - low.at);
  const mix = (channel: 0 | 1 | 2) =>
    Math.round(low.color[channel] + (high.color[channel] - low.color[channel]) * u);
  return [mix(0), mix(1), mix(2)];
}

/**
 * スタジオの環境マップ（正距円筒 512×256）を同期的に生成する。
 * 見本の CD の createStudioEnv と同じ配置（5 色の縦グラデーション＋上部の明るいソフトボックス 2 枚＋暗いフラッグ 1 枚）。
 * Skia の非同期描画を待たずに済むため、WebGPU の初期化とシェーダー構築を即座に始められる。
 */
export function createStudioEnvironment(): DecodedImage {
  const pixels = new Uint8Array(ENV_WIDTH * ENV_HEIGHT * 4);
  // 1 画素（RGBA の 4 バイト）を 1 つの数として、横 1 列ずつ塗る
  const colors = new Uint32Array(pixels.buffer);
  const fill = (x: number, y: number, width: number, [r, g, b]: Rgb) => {
    const [color = 0] = new Uint32Array(new Uint8Array([r, g, b, 255]).buffer);
    const start = y * ENV_WIDTH + x;
    colors.fill(color, start, start + width);
  };
  for (let y = 0; y < ENV_HEIGHT; y += 1) {
    fill(0, y, ENV_WIDTH, gradientAt(y / ENV_HEIGHT));
  }
  for (const { x, y, w, h, color } of RECTS) {
    for (let row = y; row < y + h; row += 1) {
      fill(x, row, w, color);
    }
  }
  return { pixels, width: ENV_WIDTH, height: ENV_HEIGHT };
}
