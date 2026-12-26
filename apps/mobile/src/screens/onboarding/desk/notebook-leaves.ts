/**
 * ノートの表紙とページの、置き場所と見た目の高さ（モデルの座標。綴じ目が x = 0、机の面がノートの底 z = -0.089）。
 * 見た目（notebook-action.ts のめくり）と、物理の当たり（desk-body.ts の poseNotebook）と、オラクルが同じ値を使う。
 * three.js も cannon-es も使わない（机のスレッドでも Node でも読める）。
 * 寸法は GLB（cream-notebook.glb）から取った。
 */

/** 表紙の付け根（綴じ目の上端）。表紙はここを通る y 軸のまわりに回る。 */
export const COVER_PIVOT: readonly [number, number, number] = [0, 0, 0.074];
/** 表紙の厚みの半分（GLB の Cover_Front は付け根から z -0.016〜0.015）。 */
const COVER_HALF_THICKNESS = 0.016;
/** 表紙の幅と、縦の長さの半分。 */
const COVER_WIDTH = 1.48;
const COVER_HALF_HEIGHT = 1.05;
/** 閉じた表紙の上の面の高さ。 */
export const COVER_TOP = 0.089;
/** 表紙を開ききる角度（0 は右に閉じた向き、π は左に倒した向き）。机まで倒しきらない。 */
export const COVER_OPEN_ANGLE = Math.PI * 0.97;
/** 表紙がこれより起きたら、開いた表紙として当てる（閉じた本体の当たりと重ならないように）。 */
export const COVER_OPEN_FROM = 0.3;

/** ページの付け根の x、ページの幅と、縦の長さの半分。 */
export const PAGE_PIVOT_X = 0.01;
export const PAGE_WIDTH = 1.44;
export const PAGE_HALF_HEIGHT = 1.012;
/** ページを左に倒しきる角度。 */
export const PAGE_MAX_ANGLE = Math.PI * 0.955;
/** めくり終えて左に重ねたページの、付け根の高さ（1 枚目）と、1 枚ごとに上がる高さ。 */
export const PAGE_LEFT_Z = 0.094;
export const PAGE_LEFT_STEP = 0.0038;
/** めくり終えたページの、真ん中の反りの高さ（左に載ったページは、付け根から先へ弓なりに盛り上がる）。 */
export const PAGE_REST_ARCH = 0.026;
/** ページの枚数。 */
export const PAGE_COUNT = 6;
/** 右に閉じているときの、index 枚目（0 から）のページの高さ（GLB の Page_01〜Page_06）。 */
function pageBaseZ(index: number): number {
  return 0.058 - 0.0028 * index;
}
/** ページの束の土台（PageBlock_Base）の上の面の高さ。全部めくると、右はこの面が見える。 */
const PAGE_BLOCK_TOP = 0.043;

/** index 枚目（0 から）のページを左に倒しきったときの角度。表紙より手前（上）に留める。 */
export function pageMaxAngle(index: number, coverAngle: number): number {
  const coverClear = Math.max(0, Math.abs(coverAngle) - 0.026);
  return Math.min(PAGE_MAX_ANGLE - index * 0.01, coverClear > 0.05 ? coverClear : PAGE_MAX_ANGLE);
}

/** 左に倒しきったページの、付け根から x0 の所の反り（高さに足す）。 */
function restingArch(x0: number): number {
  return PAGE_REST_ARCH * Math.sin((Math.PI * Math.max(0, Math.min(PAGE_WIDTH, x0))) / PAGE_WIDTH);
}

/** index 枚目（0 から）のページを、左に倒しきって重ねたときの付け根の高さ。 */
export function restingPageZ(index: number): number {
  return PAGE_LEFT_Z + index * PAGE_LEFT_STEP;
}

/** ノートの表紙とページの今の様子。 */
export type NotebookLeaves = {
  /** 表紙の角度（0 は閉じた向き）。 */
  coverAngle: number;
  /** めくり終えて、左に倒しきって載っているページの数（1 枚目から順に）。 */
  resting: number;
  /** 右に寝ていないページの数（左に載ったものと、めくっている途中のもの）。 */
  lifted: number;
};

/** 右側（綴じ目より右）で、いちばん上に見える面の高さ。 */
export function rightSurfaceZ(leaves: NotebookLeaves): number {
  if (leaves.coverAngle <= COVER_OPEN_FROM) {
    return COVER_TOP;
  }
  return leaves.lifted < PAGE_COUNT ? pageBaseZ(leaves.lifted) : PAGE_BLOCK_TOP;
}

/**
 * モデルの座標の (x, y) の真上から見たとき、いちばん上に見える表紙かページの面の高さ。ノートの外なら null。
 * 左に載ったページは、notebook-action.ts の bendPage がめくり終えた（progress = 1）ときの形。
 */
export function notebookSurfaceZ(leaves: NotebookLeaves, x: number, y: number): number | null {
  if (Math.abs(y) > COVER_HALF_HEIGHT) {
    return null;
  }
  if (x >= 0) {
    return x <= COVER_WIDTH ? rightSurfaceZ(leaves) : null;
  }
  if (leaves.coverAngle <= COVER_OPEN_FROM) {
    return null;
  }
  let top: number | null = null;
  // 表紙の内側の面（閉じたときの下の面）。開くと上を向く
  const cosC = Math.cos(leaves.coverAngle);
  const sinC = Math.sin(leaves.coverAngle);
  const coverX = (x - COVER_HALF_THICKNESS * sinC) / cosC;
  if (coverX >= 0 && coverX <= COVER_WIDTH) {
    top = COVER_PIVOT[2] + coverX * sinC - COVER_HALF_THICKNESS * cosC;
  }
  // いちばん上に載ったページ（後からめくったページほど高く、急に起きている）
  if (leaves.resting > 0 && Math.abs(y) <= PAGE_HALF_HEIGHT) {
    const index = leaves.resting - 1;
    const angle = pageMaxAngle(index, leaves.coverAngle);
    const x0 = (x - PAGE_PIVOT_X) / Math.cos(angle);
    if (x0 >= 0 && x0 <= PAGE_WIDTH) {
      const z = restingPageZ(index) + x0 * Math.sin(angle) + restingArch(x0);
      top = top === null ? z : Math.max(top, z);
    }
  }
  return top;
}
