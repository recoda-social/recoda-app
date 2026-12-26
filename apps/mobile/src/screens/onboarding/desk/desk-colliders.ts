import {
  COVER_OPEN_ANGLE,
  PAGE_COUNT,
  PAGE_HALF_HEIGHT,
  PAGE_PIVOT_X,
  PAGE_REST_ARCH,
  PAGE_WIDTH,
  notebookSurfaceZ,
  pageMaxAngle,
  restingPageZ,
} from "./notebook-leaves.ts";
import type { NotebookLeaves } from "./notebook-leaves.ts";
import type { DeskModelKind } from "./materials.ts";
import type { Surface } from "./rigid-body.ts";

/**
 * 机の物の、当たりの形と重さ。物の形を箱と円柱の組み合わせで近づける。
 * 形はモデルの座標で書く。机に置くときの向き・大きさは、desk-body.ts が掛ける。
 */

export type Triple = readonly [number, number, number];

type BoxPart = { shape: "box"; center: Triple; half: Triple; rotationZ?: number; group?: string };
type CylinderPart = {
  shape: "cylinder";
  center: Triple;
  radius: number;
  halfLength: number;
  /** 軸の向き。x の円柱（ヘッドホンのイヤーカップ）は、丸いまま転がる。 */
  axis: "x" | "y" | "z";
  group?: string;
};
/** 当たりの形の 1 つ。group を付けた形は、あとからまとめて動かせる（ペンのキャップなど）。 */
export type ColliderPart = BoxPart | CylinderPart;

type ColliderSpec = {
  /** 重さ（kg）。 */
  mass: number;
  /**
   * 重心（モデルの座標）。省くと外接箱の中心。
   * 万年筆は、クリップで外接箱の中心が軸からずれ、置いた向きから転がってしまうので、軸の上に置く。
   */
  centerOfMass?: Triple;
  surface: Surface;
  parts: ReadonlyArray<ColliderPart>;
};

function box(
  center: Triple,
  half: Triple,
  options: Pick<BoxPart, "rotationZ" | "group"> = {},
): BoxPart {
  return { shape: "box", center, half, ...options };
}

/** 軸（y 軸）に沿う円柱。万年筆の部分に使う。 */
function rod(y: number, z: number, radius: number, halfLength: number): CylinderPart {
  return { shape: "cylinder", center: [0, y, z], radius, halfLength, axis: "y" };
}

/** ヘッドバンドの弧（GLB では x ±0.478、y 0.166〜0.738）を、短い箱を並べて近づける。 */
function headbandArc(): Array<ColliderPart> {
  const radius = 0.455;
  const centerY = 0.26;
  // 箱が多いほど当たりの計算が重い。6 つでも、弧から外れるのは 2 mm ほど（箱の厚みの内）
  const count = 6;
  return Array.from({ length: count }, (_, index) => {
    const angle = (Math.PI * (index + 0.5)) / count;
    return box(
      [radius * Math.cos(angle), centerY + radius * Math.sin(angle), 0],
      [0.024, (radius * Math.PI) / count / 2 + 0.008, 0.083],
      { rotationZ: angle },
    );
  });
}

/**
 * イヤーカップ（中心から左右へ 0.1545、y -0.451〜0、z ±0.222）。先は丸く、机に立てると転がって倒れる。
 * バンドの側は、寝かせたときに見た目どおり水平に支えるよう、箱にする。
 */
function earCup(x: number): Array<ColliderPart> {
  const radius = 0.222;
  const y = radius - 0.451;
  return [
    { shape: "cylinder", center: [x, y, 0], radius, halfLength: 0.1545, axis: "x" },
    box([x, y / 2, 0], [0.1545, -y / 2, radius]),
  ];
}

/** 左に載ったページの当たりを、幅で分ける数。 */
const RESTING_PAGE_PIECES = 5;
/** 左に載ったページの当たりの下の面を、表紙の内側の面より、これだけ深くする（すき間を残さない）。 */
const RESTING_PAGE_OVERLAP = 0.01;

/**
 * 左に載ったいちばん上のページの当たり（ページの入れ物の座標。付け根が原点、ページは x 0〜PAGE_WIDTH の z = 0 の面）。
 * 左に倒すと入れ物の z 軸は下を向くので、見えている面（上）は z の負の側。反り（restingArch）は、倒したあとの
 * 上向きに足されるので、箱の上の面を、その幅の反りの平均だけ z の負の側へ出す。
 * 左に載ったページは表紙より急に起きていて、先ほど表紙から離れる（見た目にすき間がある）。物がページの先から
 * そのすき間へ入り込まないよう、箱の下の面を、表紙の内側の面まで届かせる（いちばん離れる 6 枚目で測る）。
 */
function restingPageParts(): Array<ColliderPart> {
  const width = PAGE_WIDTH / RESTING_PAGE_PIECES;
  const top = PAGE_COUNT - 1;
  const angle = pageMaxAngle(top, COVER_OPEN_ANGLE);
  const open: NotebookLeaves = { coverAngle: COVER_OPEN_ANGLE, resting: 0, lifted: 0 };
  return Array.from({ length: RESTING_PAGE_PIECES }, (_, index) => {
    const start = index * width;
    // 反り PAGE_REST_ARCH · sin(π x / PAGE_WIDTH) の、この幅での平均
    const arch =
      (PAGE_REST_ARCH *
        (Math.cos((Math.PI * start) / PAGE_WIDTH) -
          Math.cos((Math.PI * (start + width)) / PAGE_WIDTH))) /
      ((Math.PI * width) / PAGE_WIDTH);
    // この幅の先の端での、反りを除いたページの面と、表紙の内側の面との高さの差
    const end = start + width;
    const pageLine = restingPageZ(top) + end * Math.sin(angle);
    const cover = notebookSurfaceZ(open, PAGE_PIVOT_X + end * Math.cos(angle), 0) ?? pageLine;
    const depth = (arch + pageLine - cover + RESTING_PAGE_OVERLAP) / Math.abs(Math.cos(angle));
    return box(
      [start + width / 2, 0, -arch + depth / 2],
      [width / 2, PAGE_HALF_HEIGHT, depth / 2],
      { group: "left" },
    );
  });
}

/** 万年筆のキャップ（胴とクリップ）。本体に付いているときも、外して別の物にしたときも、同じ形を使う。 */
const PEN_CAP_PARTS: ReadonlyArray<ColliderPart> = [
  rod(0.411, 0, 0.079, 0.299),
  box([0, 0.416, -0.094], [0.014, 0.225, 0.02]),
];

/** 万年筆の樹脂の軸。転がりは、クリップと胴の段ですぐに止まる（半径の 6 分の 1 ほど）。 */
const PEN_SURFACE: Surface = { friction: 0.3, restitution: 0.15, rollingResistance: 0.01 };

/** 体の種類。机の 6 つの物と、本体から外したキャップ。 */
export type DeskBodyKind = DeskModelKind | "penCap";

/** 物ごとの当たりの形と重さ。寸法は GLB の外接箱から取った。 */
export const DESK_COLLIDERS: Record<DeskBodyKind, ColliderSpec> = {
  cd: {
    mass: 0.016,
    surface: { friction: 0.25, restitution: 0.2, rollingResistance: 0.001 },
    parts: [{ shape: "cylinder", center: [0, 0, 0], radius: 0.06, halfLength: 0.0009, axis: "z" }],
  },
  headphone: {
    mass: 0.25,
    // 重さはイヤーカップに集まる（中身が一様だとしたときの重心）
    centerOfMass: [0, -0.148, 0],
    // 転がりにくさを大きくすると、イヤーカップの縁で立ったまま止まる（0.01 で、傾きが 6 度まで倒れない）
    surface: { friction: 0.7, restitution: 0.1, rollingResistance: 0.001 },
    parts: [
      ...earCup(-0.3515),
      ...earCup(0.3515),
      // スライダー（x 0.409〜0.491、y -0.267〜0.203）
      box([-0.45, -0.032, 0], [0.041, 0.235, 0.059]),
      box([0.45, -0.032, 0], [0.041, 0.235, 0.059]),
      ...headbandArc(),
    ],
  },
  pen: {
    mass: 0.03,
    centerOfMass: [0, 0, 0],
    surface: PEN_SURFACE,
    parts: [
      rod(-0.305, 0, 0.069, 0.405),
      rod(0.26, 0, 0.06, 0.16),
      // ペン先（ペン芯と、y 0.615 まで伸びるニブ）。キャップを外すと出てくる。先へ行くほど細い
      rod(0.47, 0.004, 0.042, 0.05),
      rod(0.5675, 0.008, 0.026, 0.0475),
      ...PEN_CAP_PARTS.map((part) => ({ ...part, group: "cap" })),
    ],
  },
  penCap: {
    mass: 0.008,
    centerOfMass: [0, 0.411, 0],
    surface: PEN_SURFACE,
    parts: PEN_CAP_PARTS,
  },
  cassette: {
    mass: 0.045,
    surface: { friction: 0.3, restitution: 0.2, rollingResistance: 0.001 },
    parts: [box([0, 0, 0], [0.502, 0.319, 0.066])],
  },
  notebook: {
    mass: 0.35,
    surface: { friction: 0.45, restitution: 0.02, rollingResistance: 0.004 },
    parts: [
      // 裏表紙とページの束の土台（PageBlock_Base の上の面 z 0.043 まで）
      box([0.711, 0, -0.023], [0.769, 1.05, 0.066]),
      // 右に寝ているページと、閉じた表紙（閉じているときの上の面 z 0.089）。表紙を開いたり、ページをめくったりすると、
      // 上の面を、右に残ったいちばん上のページの高さまで下げる（poseNotebook。z だけ動かす）
      box([0.711, 0, 0.066], [0.769, 1.05, 0.023], { group: "right" }),
      // 開いた表紙（表紙の厚みだけ）。表紙の入れ物の座標（綴じ目が原点）で書き、表紙と一緒に回す。
      // 閉じているあいだは当たらない
      box([0.74, 0, 0], [0.74, 1.05, 0.016], { group: "open" }),
      // めくっている途中のページ。ページの入れ物の座標（付け根が原点）で書き、めくる角度に合わせて回す。
      // めくっていないあいだは当たらない
      box([0.72, 0, 0.012], [0.72, 1.01, 0.012], { group: "page" }),
      // めくり終えて左に載ったページの、いちばん上の 1 枚。そのページの入れ物の座標で書き、そのページと一緒に回す。
      // ページは弓なりに反っているので、幅を 5 つに分け、それぞれの上の面を、その幅の反りの平均の高さにする
      ...restingPageParts(),
    ],
  },
  memo: {
    mass: 0.0034,
    surface: { friction: 0.4, restitution: 0, rollingResistance: 0.002 },
    parts: [box([0, 0, 0], [0.39, 0.53, 0.0085])],
  },
};
