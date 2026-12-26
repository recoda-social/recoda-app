import { Body } from "cannon-es";
import type { World } from "cannon-es";
import type { Point2 } from "./body-shapes.ts";
import { collide } from "./collide.ts";
import type { Approach } from "./collide.ts";
import { placedHulls } from "./placed-hull.ts";
import type { PlacedHull } from "./placed-hull.ts";

/** 載っているとみなす、すき間の上限（場面の単位。約 0.5 mm）と、面の向きの下限（法線の z）。 */
const RESTING_GAP = 0.003;
const RESTING: Approach = { x: 0, y: 0, z: 0, slack: RESTING_GAP };
const RESTING_SLOPE = 0.5;

/** body の上に、じかに載っている物（眠っていても分かるよう、その場で触れている所を求める）。 */
function ridersOf(world: World, body: Body): ReadonlySet<Body> {
  body.updateAABB();
  const riders = new Set<Body>();
  for (const other of world.bodies) {
    if (other === body || other.type !== Body.DYNAMIC || !body.aabb.overlaps(raised(other))) {
      continue;
    }
    collide(body, other, RESTING, ({ normal }) => {
      if (normal.z > RESTING_SLOPE) {
        riders.add(other);
      }
    });
  }
  return riders;
}

/** RESTING_GAP だけ下へ広げた、体の外接箱。 */
function raised(body: Body): Body["aabb"] {
  body.updateAABB();
  const box = body.aabb.clone();
  box.lowerBound.z -= RESTING_GAP;
  return box;
}

/** body の上に、ほかの動く物が載っているか。 */
export function carriesLoad(world: World, body: Body): boolean {
  return ridersOf(world, body).size > 0;
}

/** 体の下を調べる点を、形の角から形の中心へこの割合まで寄せる（円柱の角も、形の縁より内に入る）。 */
const FOOTPRINT_INSET = 0.95;
/** 体の輪郭の辺の上に、この間隔（場面の単位）ごとにも点を置く（長い辺の途中の細い物を見落とさない）。 */
const FOOTPRINT_SPACING = 0.4;

/** o から見て、a から b へ反時計回りに曲がるなら正。 */
function cross(o: Point2, a: Point2, b: Point2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** 順に並んだ点から、凸の側の折れ線だけを残す（最後の点は除く）。 */
function convexChain(list: ReadonlyArray<Point2>): Array<Point2> {
  const out: Array<Point2> = [];
  for (const point of list) {
    for (
      let last = out.at(-1), before = out.at(-2);
      last && before && cross(before, last, point) <= 0;
      last = out.at(-1), before = out.at(-2)
    ) {
      out.pop();
    }
    out.push(point);
  }
  out.pop();
  return out;
}

/** 点の集まりを囲む、いちばん小さな凸の多角形（反時計回り）。 */
function convexHull(points: ReadonlyArray<Point2>): Array<Point2> {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) {
    return sorted;
  }
  return [...convexChain(sorted), ...convexChain(sorted.slice().reverse())];
}

/**
 * 体の下を調べる点（世界の x と y）。当たりの形の角（形の中心へ少し寄せたもの）を真上から見た輪郭の角と、
 * 輪郭の辺の上の点と、体の中心。体全体の外接箱（世界の軸の向き）の角は使わない。机の上で回して置いた物（ノート）では、
 * 箱の角が体の外に出て、横にある物（ノートの角から落ちかけた CD）を下の物と取り違え、その上へ乗り上げてしまう。
 */
function footprintOf(self: Body): Array<Point2> {
  const corners: Array<Point2> = [];
  for (const hull of placedHulls(self)) {
    for (const { x, y } of hull?.corners ?? []) {
      const { center } = hull ?? { center: self.position };
      corners.push({
        x: center.x + (x - center.x) * FOOTPRINT_INSET,
        y: center.y + (y - center.y) * FOOTPRINT_INSET,
      });
    }
  }
  const outline = convexHull(corners);
  const points: Array<Point2> = [{ x: self.position.x, y: self.position.y }];
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length] ?? point;
    const dx = next.x - point.x;
    const dy = next.y - point.y;
    const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dy) / FOOTPRINT_SPACING));
    for (let piece = 0; piece < pieces; piece += 1) {
      const t = piece / pieces;
      points.push({ x: point.x + dx * t, y: point.y + dy * t });
    }
  });
  return points;
}

/** 体が無い所の高さ。 */
const NOWHERE = -1;
/** これより寝ていない（ほとんど縦の）面は、上の面とみなさない。 */
const FACE_PRECISION = 0.0001;
/** 丸めの差で、形の縁の上の点を落とさないためのゆとり。 */
const EDGE_MARGIN = 1e-6;

/** 形の、点 (x, y) の真上から見える面の高さ。形が無い所では NOWHERE。 */
function topOf({ source, corners, normals, low, high }: PlacedHull, { x, y }: Point2): number {
  if (
    x < low.x - EDGE_MARGIN ||
    x > high.x + EDGE_MARGIN ||
    y < low.y - EDGE_MARGIN ||
    y > high.y + EDGE_MARGIN
  ) {
    return NOWHERE;
  }
  for (const [index, face] of source.faces.entries()) {
    const normal = normals[index];
    const on = corners[face[0] ?? 0];
    if (!normal || !on || normal.z < FACE_PRECISION) {
      continue;
    }
    // 上を向いた面の角は、真上から見て反時計回りに並ぶ。どの縁から見ても左にあれば、面の中
    const inside = face.every((corner, k) => {
      const start = corners[corner];
      const end = corners[face[(k + 1) % face.length] ?? 0];
      return start && end && cross(start, end, { x, y }) >= -EDGE_MARGIN;
    });
    if (inside) {
      return on.z - (normal.x * (x - on.x) + normal.y * (y - on.y)) / normal.z;
    }
  }
  return NOWHERE;
}

/** 体の上面の高さを、点ごとに求める。体が無い所では NOWHERE。 */
function topsOf(body: Body, points: ReadonlyArray<Point2>): Array<number> {
  const hulls = placedHulls(body);
  return points.map((point) =>
    hulls.reduce((top, hull) => (hull ? Math.max(top, topOf(hull, point)) : top), NOWHERE),
  );
}

/** 点 (x, y) が、反時計回りの凸の多角形の中（縁を含む）にあるか。 */
function isInside(polygon: ReadonlyArray<Point2>, point: Point2): boolean {
  return polygon.every((start, index) => {
    const end = polygon[(index + 1) % polygon.length] ?? start;
    return cross(start, end, point) >= -EDGE_MARGIN;
  });
}

/** 真上から見て、線分 ab が線分 cd と交わる所の、ab の上の割合。交わらなければ null。 */
function crossingOf(a: Point2, b: Point2, c: Point2, d: Point2): number | null {
  const startSide = cross(c, d, a);
  const endSide = cross(c, d, b);
  if (startSide * endSide >= 0 || cross(a, b, c) * cross(a, b, d) > 0) {
    return null;
  }
  return startSide / (startSide - endSide);
}

/**
 * 形の、area（真上から見た凸の多角形）の中でいちばん高い所の高さ。重なっていなければ NOWHERE。
 * 形の上の面は、平らな面をつないだ凸の屋根なので、いちばん高い所は、形の角か、area の角の真上か、
 * 形の辺と area の辺が交わる所のどれかにある。点を並べて調べるのと違い、細い物（ペン先、ヘッドホンの帯）も見落とさない。
 */
function highestWithin(hull: PlacedHull, area: ReadonlyArray<Point2>, bounds: Bounds): number {
  const { source, corners, low, high } = hull;
  if (low.x > bounds.maxX || high.x < bounds.minX || low.y > bounds.maxY || high.y < bounds.minY) {
    return NOWHERE;
  }
  let highest = NOWHERE;
  for (const corner of corners) {
    if (corner.z > highest && isInside(area, corner)) {
      highest = corner.z;
    }
  }
  if (highest >= high.z - EDGE_MARGIN) {
    return highest;
  }
  for (const point of area) {
    highest = Math.max(highest, topOf(hull, point));
  }
  for (const face of source.faces) {
    face.forEach((corner, k) => {
      const start = corners[corner];
      const end = corners[face[(k + 1) % face.length] ?? 0];
      if (!start || !end || Math.max(start.z, end.z) <= highest) {
        return;
      }
      area.forEach((from, index) => {
        const share = crossingOf(start, end, from, area[(index + 1) % area.length] ?? from);
        if (share !== null) {
          highest = Math.max(highest, start.z + (end.z - start.z) * share);
        }
      });
    });
  }
  return highest;
}

type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

function boundsOf(points: ReadonlyArray<Point2>): Bounds {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

/**
 * 体を offsets の順に動かすあいだに通る範囲の、下にある面（机の面か、ほかの物の上面）のうち、いちばん高いものの高さ。
 * 自分と、自分の上に載っている物（同じ点で自分より上にある物と、上から触れている物）は数えない
 * （数えると、上に載った物の高さを目指して、持った物が上がり続ける）。
 */
export function supportHeight(world: World, self: Body, offsets: ReadonlyArray<Point2>): number {
  const footprint = footprintOf(self);
  const selfTops = topsOf(self, footprint);
  const riders = ridersOf(world, self);
  const swept = convexHull(
    offsets.flatMap((offset) =>
      footprint.map(({ x, y }) => ({ x: x + offset.x, y: y + offset.y })),
    ),
  );
  const bounds = boundsOf(swept);
  let highest = 0;
  for (const other of world.bodies) {
    if (other === self || other.mass === 0 || riders.has(other)) {
      continue;
    }
    // 自分の真上にある物は、自分の上に載っている
    const above = topsOf(other, footprint).some(
      (top, index) => (selfTops[index] ?? NOWHERE) >= 0 && top > (selfTops[index] ?? 0),
    );
    if (!above) {
      for (const hull of placedHulls(other)) {
        highest = hull ? Math.max(highest, highestWithin(hull, swept, bounds)) : highest;
      }
    }
  }
  return highest;
}
