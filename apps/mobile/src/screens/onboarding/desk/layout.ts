import { Euler, Quaternion } from "three/webgpu";
import type { DeskModelKind } from "./materials.ts";

/**
 * 机の上に置く 1 つの物。モデルのファイル（Metro のアセット）は desk-assets.ts にある
 * （このファイルは机の worklet のスレッドでも読み込むので、アセットを import しない）。
 * 位置は画面に対する割合（左上が 0、右下が 1）で、物の外接箱の中心を置く。
 * 画面の縦横比が変わっても、端からはみ出し具合が同じに見える。
 */
export type DeskItemSpec = {
  kind: DeskModelKind;
  /** 画面の幅に対する、中心の横の位置。 */
  x: number;
  /** 画面の高さに対する、中心の縦の位置。 */
  y: number;
  /** 寝かせ方。モデルの軸のまわりに回す角度（ラジアン、X → Y → Z の順）。 */
  lay: readonly [number, number, number];
  /**
   * 向き（四元数 x, y, z, w）。あれば lay の代わりに使う。
   * 見本合わせの画面で回して決めた向きを、画面に出る数値のまま書く。
   */
  pose?: readonly [number, number, number, number];
  /** 机の上で回す角度（ラジアン、画面の奥へ向かう軸のまわり、反時計回りが正）。 */
  spin: number;
  scale: number;
};

/** 画面の幅に写る机の広さ（ワールドの単位。1 単位がおよそ 10 cm）。 */
export const DESK_VISIBLE_WIDTH = 2.3;

// 見本の 1 枚目の構図。物は画面の端に寄せ、中央の文字のまわりを空ける。
// CD のモデルはメートル単位（半径 0.06）なので、デシメートル基準の他の物に合わせて 10 倍の倍率を掛ける。
export const DESK_ITEMS: ReadonlyArray<DeskItemSpec> = [
  // 裏面（記録面）を上に向けて置く（Y のまわりに半回転）
  { kind: "cd", x: 0.15, y: 0.09, lay: [0, Math.PI, 0], spin: 0.4, scale: 7.8 },
  {
    kind: "headphone",
    x: 0.84,
    y: 0.15,
    // 正面を上に向けて平らに寝かせる（Y のまわりに半回転）。
    // 見本合わせで決めた向き（pose: [-0.0214, 0.9981, -0.0576, 0.0043]）から、机に対する傾きと回転を除いた
    lay: [0, Math.PI, 0],
    // 机の上で右（時計回り）に少し回す
    spin: -0.35,
    scale: 1.2,
  },
  { kind: "memo", x: 0.045, y: 0.47, lay: [0, 0, 0], spin: -0.2, scale: 0.78 },
  {
    kind: "pen",
    x: 0.965,
    y: 0.53,
    // 軸（Y）のまわりに約 149° 回し、裏（-Z）にあるクリップを左上へ向けて見せる。
    // 見本合わせで決めた向き（pose: [-0.0176, 0.9634, -0.0121, 0.2674]）から、机に対する傾きを除いた
    lay: [0, 2.6001, 0],
    spin: 0,
    scale: 0.9,
  },
  {
    kind: "cassette",
    x: 0.12,
    y: 0.73,
    lay: [0, 0, 0],
    spin: Math.PI / 2,
    scale: 0.92,
  },
  {
    kind: "notebook",
    x: 0.93,
    y: 0.97,
    lay: [0, 0, 0],
    spin: 0.18,
    scale: 0.92,
  },
];

/** 置くときの向き（机の上の回転 spin は含まない）。pose があればそれを、無ければ lay を使う。 */
export function deskItemOrientation(spec: DeskItemSpec): Quaternion {
  if (spec.pose) {
    return new Quaternion(...spec.pose).normalize();
  }
  return new Quaternion().setFromEuler(new Euler(...spec.lay));
}
