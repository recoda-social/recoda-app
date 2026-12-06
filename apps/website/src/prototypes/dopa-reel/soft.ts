/**
 * 縁を作らないための色の道具。
 * 2 点だけのグラデーションは、透明になる位置が線に見える。ease-in-out の曲線で 15 点に刻んで、その線を消す。
 */
const STEPS = 14;

function easeStops(color: string, from: number, to: number) {
  const stops: Array<string> = [];
  for (let k = 0; k <= STEPS; k++) {
    const t = k / STEPS;
    const alpha = 1 - (1 - Math.cos(Math.PI * t)) / 2;
    const at = from + (to - from) * t;
    stops.push(
      `color-mix(in srgb, ${color} ${(alpha * 100).toFixed(1)}%, transparent) ${at.toFixed(1)}%`,
    );
  }
  return stops.join(", ");
}

/** 中心が color で、外へ ease-in-out で透明になる円。 */
export function softRadial(color: string, shape = "closest-side") {
  return `radial-gradient(${shape}, ${easeStops(color, 0, 100)})`;
}

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = ([r, g, b]: Rgb) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

/** 2 色を t（0〜1）の割合で混ぜる。 */
export function mixHex(a: string, b: string, t: number) {
  const x = toRgb(a);
  const y = toRgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
