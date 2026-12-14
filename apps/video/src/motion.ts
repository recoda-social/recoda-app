import { Easing, interpolate } from "remotion";

/** website の motion.stylex.ts と同じ曲線。 */
export const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
/** 終わりが長い ease-in-out（プレイブック §4.1 の実測に近い値）。 */
export const easeInOutLong = Easing.bezier(0.55, 0, 0.15, 1);

/** frame が from から to へ進むあいだに 0 → 1。範囲の外は端の値に止める。 */
export function progress(
  frame: number,
  from: number,
  to: number,
  easing: (t: number) => number = (t) => t,
): number {
  return interpolate(frame, [from, to], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing,
  });
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
