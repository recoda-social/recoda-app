import { Plane, Vec3 } from "cannon-es";
import type { Body } from "cannon-es";
import { placedHulls } from "./placed-hull.ts";
import type { PlacedHull } from "./placed-hull.ts";

/**
 * 2 つの体の、触れている（または、もうすぐ触れる）所を求める。
 * 重なってからではなく、すき間が、1 歩で近づきうる長さ（Approach）以下になったら接点を作る。解く側（contact-solver.ts）は、すき間が埋まるところまで
 * 近づくのを許し、それより先へは進ませない。そのため、1 歩で薄い物（CD・メモ）を飛び越えない。
 */

/** 接点の 1 つ。 */
type ContactPoint = {
  /** 前の 1 歩の同じ接点を見分ける番号（形の角・辺の組から決まる）。 */
  id: number;
  /** 世界の位置（2 つの面の真ん中）。 */
  x: number;
  y: number;
  z: number;
  /** すき間（重なっていれば負）。 */
  gap: number;
};

/**
 * 1 歩で、体 A が体 B へどれだけ近づきうるか。(x, y, z) は、B から見た A の動き。slack は、どの向きにも見込むすき間。
 * 向きで分けるので、物の上を横へ通り過ぎるだけの物とは、接点を作らない。
 */
export type Approach = { x: number; y: number; z: number; slack: number };

/** A から B への向き (x, y, z) に、近づきうる長さ。 */
function reachAlong(approach: Approach, x: number, y: number, z: number): number {
  return approach.slack + Math.max(0, approach.x * x + approach.y * y + approach.z * z);
}

type Box = { low: Vec3; high: Vec3 };

/** 世界の軸に沿う 2 つの箱が、1 歩では触れないほど離れているか。 */
export function isFar({ low, high }: Box, to: Box, approach: Approach): boolean {
  const { x, y, z, slack } = approach;
  return (
    to.low.x - high.x > slack + Math.max(0, x) ||
    low.x - to.high.x > slack + Math.max(0, -x) ||
    to.low.y - high.y > slack + Math.max(0, y) ||
    low.y - to.high.y > slack + Math.max(0, -y) ||
    to.low.z - high.z > slack + Math.max(0, z) ||
    low.z - to.high.z > slack + Math.max(0, -z)
  );
}

/** 形の組の接点。法線は、形 A から形 B へ向く。 */
export type Contact = { normal: Vec3; points: Array<ContactPoint> };

/** 分離軸を調べるときに、面の軸を辺の軸より優先する差。面で支えた物が、辺の接点に切り替わって揺れるのを防ぐ。 */
const FACE_PREFERENCE = 0.002;
/** 辺の外積がこれより短ければ、2 つの辺は平行（面の軸で足りる）。 */
const PARALLEL = 1e-4;
/** 辺どうしの法線が、面の法線とこの余弦（約 11 度）より近ければ、面の接点を使う。 */
const NEARLY_FACING = 0.98;

/** 体 a と体 b の形の組ごとに、1 歩で触れうる接点を visit に渡す。key は形の組の番号。面（机・壁）は、b のほうに渡す。 */
export function collide(
  a: Body,
  b: Body,
  approach: Approach,
  visit: (contact: Contact, key: number) => void,
): void {
  const hullsA = placedHulls(a);
  const hullsB = placedHulls(b);
  a.shapes.forEach((shapeA, i) => {
    const hullA = hullsA[i];
    b.shapes.forEach((shapeB, j) => {
      const hullB = hullsB[j];
      const key = shapeA.id * 65_536 + shapeB.id;
      if (hullA && hullB) {
        report(collideHulls(hullA, hullB, approach, key), key, visit);
      } else if (hullA && shapeB instanceof Plane) {
        report(collidePlane(hullA, b, approach), key, visit);
      }
    });
  });
}

function report(
  contact: Contact | null,
  key: number,
  visit: (contact: Contact, key: number) => void,
): void {
  if (contact && contact.points.length > 0) {
    visit(contact, key);
  }
}

const UP = new Vec3(0, 0, 1);

/** 多面体の角と、面（机・壁。表は plane の体の +z）。 */
function collidePlane(hull: PlacedHull, plane: Body, approach: Approach): Contact | null {
  const up = plane.quaternion.vmult(UP);
  const normal = up.negate();
  const reach = reachAlong(approach, normal.x, normal.y, normal.z);
  const level = up.dot(plane.position);
  if (lowestCorner(hull, up) - level > reach) {
    return null;
  }
  // 面に向いた面の角だけを使う（反対の面の角は、もっと離れている）
  const points = faceCorners(hull, faceToward(hull, normal)).flatMap(({ id, at }) => {
    const gap = at.dot(up) - level;
    return gap <= reach ? [contactPoint(id, at, up, gap)] : [];
  });
  return { normal, points };
}

/** 外接箱の角のうち、normal の向きでいちばん手前の高さ（形の角は、必ずこれより先にある）。 */
function lowestCorner({ low, high }: PlacedHull, normal: Vec3): number {
  return (
    normal.x * (normal.x > 0 ? low.x : high.x) +
    normal.y * (normal.y > 0 ? low.y : high.y) +
    normal.z * (normal.z > 0 ? low.z : high.z)
  );
}

/** 面から gap だけ離れた点 on を、2 つの面の真ん中へ寄せた接点。 */
function contactPoint(id: number, on: Vec3, normal: Vec3, gap: number): ContactPoint {
  const half = gap / 2;
  return {
    id,
    x: on.x - normal.x * half,
    y: on.y - normal.y * half,
    z: on.z - normal.z * half,
    gap,
  };
}

/**
 * 分離軸の候補。gap は、軸の上での 2 つの形のすき間。sign は、A から B への向きが軸の向き（1）か逆（-1）か。
 * apart は、1 歩ではすき間が埋まらないか。
 */
type Separation = { gap: number; sign: 1 | -1; apart: boolean };
const separation: Separation = { gap: 0, sign: 1, apart: false };

/** 軸の上に投影した、2 つの形のすき間。 */
function separate(a: PlacedHull, b: PlacedHull, { x, y, z }: Vec3, approach: Approach): Separation {
  const middle =
    (b.center.x - a.center.x) * x + (b.center.y - a.center.y) * y + (b.center.z - a.center.z) * z;
  // 形はどれも中心について対称なので、中心からの半分の長さだけでよい
  separation.gap = Math.abs(middle) - radiusAlong(a, x, y, z) - radiusAlong(b, x, y, z);
  separation.sign = middle < 0 ? -1 : 1;
  const { gap, sign } = separation;
  separation.apart =
    gap > approach.slack && gap > reachAlong(approach, x * sign, y * sign, z * sign);
  return separation;
}

/** 形の中心から、軸の向きにいちばん遠い角までの長さ。 */
function radiusAlong(hull: PlacedHull, x: number, y: number, z: number): number {
  const { corners, center, normals, axes, halfAlong } = hull;
  if (halfAlong) {
    // 箱: 3 つの面の法線に、箱の半分の長さを掛けて足す
    let radius = 0;
    axes.forEach((axis, index) => {
      const normal = normals[axis] ?? Vec3.ZERO;
      radius += Math.abs(normal.x * x + normal.y * y + normal.z * z) * (halfAlong[index] ?? 0);
    });
    return radius;
  }
  let radius = 0;
  for (const corner of corners) {
    radius = Math.max(
      radius,
      (corner.x - center.x) * x + (corner.y - center.y) * y + (corner.z - center.z) * z,
    );
  }
  return radius;
}

/** 形の組ごとの、前に 2 つを分けていた軸。離れている組は、次の 1 歩もたいてい同じ軸で離れている。 */
const lastAxes = new Map<number, Vec3>();
const crossed = new Vec3();

/** 分離軸の判定で、すき間がいちばん大きい（重なりがいちばん浅い）軸を選び、接点を作る。 */
function collideHulls(
  a: PlacedHull,
  b: PlacedHull,
  approach: Approach,
  key: number,
): Contact | null {
  if (isFar(a, b, approach)) {
    return null;
  }
  const last = lastAxes.get(key);
  if (last && separate(a, b, last, approach).apart) {
    return null;
  }
  const normal = new Vec3();
  let best = -Infinity;
  /** 軸を調べる。離れていれば true。 */
  const isApart = (axis: Vec3, preference: number) => {
    const { gap, sign, apart } = separate(a, b, axis, approach);
    if (apart) {
      lastAxes.set(key, axis.clone());
      return true;
    }
    if (gap - preference > best) {
      best = gap - preference;
      axis.scale(sign, normal);
      return false;
    }
    return false;
  };
  for (const hull of [a, b]) {
    for (const index of hull.axes) {
      const axis = hull.normals[index];
      if (axis && isApart(axis, 0)) {
        return null;
      }
    }
  }
  const bestFace = best;
  let edgeA: PlacedHull["edges"][number] | null = null;
  let edgeB: PlacedHull["edges"][number] | null = null;
  for (const fromA of a.edges) {
    for (const fromB of b.edges) {
      fromA.direction.cross(fromB.direction, crossed);
      const length = crossed.length();
      if (length < PARALLEL) {
        continue;
      }
      crossed.scale(1 / length, crossed);
      const before = best;
      if (isApart(crossed, FACE_PREFERENCE)) {
        return null;
      }
      if (best > before) {
        edgeA = fromA;
        edgeB = fromB;
      }
    }
  }
  // 法線が面の向きに近い辺の組は、面で支えているとみなす（辺の接点は 1 点しかなく、支えきれない）
  if (edgeA && edgeB && best > bestFace && facingOf(a, b, normal) < NEARLY_FACING) {
    return edgeContact(a, b, edgeA, edgeB, normal, best + FACE_PREFERENCE);
  }
  return faceContact(a, b, normal, approach);
}

/** 向きが direction の辺のうち、normal の向きにいちばん出ている辺の、始まりの角。 */
function supportEdge(hull: PlacedHull, edge: PlacedHull["edges"][number], normal: Vec3): Vec3 {
  let best = -Infinity;
  let found = hull.center;
  for (const [start] of edge.pairs) {
    const corner = hull.corners[start];
    const height = corner ? corner.dot(normal) : -Infinity;
    if (corner && height > best) {
      best = height;
      found = corner;
    }
  }
  return found;
}

/** 辺どうしの接点。2 つの辺を延ばした線の、いちばん近い点の真ん中。 */
function edgeContact(
  a: PlacedHull,
  b: PlacedHull,
  edgeA: PlacedHull["edges"][number],
  edgeB: PlacedHull["edges"][number],
  normal: Vec3,
  gap: number,
): Contact {
  const startA = supportEdge(a, edgeA, normal);
  const startB = supportEdge(b, edgeB, normal.negate());
  const between = startA.vsub(startB);
  const across = edgeA.direction.dot(edgeB.direction);
  const alongA = edgeA.direction.dot(between);
  const alongB = edgeB.direction.dot(between);
  const t = (across * alongA - alongB) / (across * across - 1);
  const on = startB.vadd(edgeB.direction.scale(t));
  return { normal, points: [contactPoint(-1, on, normal, gap)] };
}

/** 法線が direction にいちばん近い面の番号。 */
function faceToward(hull: PlacedHull, direction: Vec3): number {
  let best = -Infinity;
  let found = 0;
  hull.normals.forEach((normal, index) => {
    const facing = normal.dot(direction);
    if (facing > best) {
      best = facing;
      found = index;
    }
  });
  return found;
}

/** normal に、a か b の面がどれだけ真っすぐ向いているか（真っすぐなら 1）。 */
function facingOf(a: PlacedHull, b: PlacedHull, normal: Vec3): number {
  return Math.max(
    ...[...a.normals, ...b.normals].map((faceNormal) => Math.abs(faceNormal.dot(normal))),
  );
}

type ClipPoint = { id: number; at: Vec3 };

/** 面の角と、その番号。 */
function faceCorners(hull: PlacedHull, face: number): Array<ClipPoint> {
  return (hull.source.faces[face] ?? []).flatMap((id) => {
    const at = hull.corners[id];
    return at ? [{ id, at }] : [];
  });
}

/** 面で支える接点。相手の面を、基準の面の縁で切り取り、基準の面に近い点を残す。 */
function faceContact(a: PlacedHull, b: PlacedHull, normal: Vec3, approach: Approach): Contact {
  const back = normal.negate();
  const faceA = faceToward(a, normal);
  const faceB = faceToward(b, back);
  // 法線により真っすぐ向いた面を、基準にする（同じくらいなら A）
  const facingA = a.normals[faceA]?.dot(normal) ?? 0;
  const facingB = b.normals[faceB]?.dot(back) ?? 0;
  const fromA = facingA >= facingB - 1e-4;
  const [base, baseFace, other, otherFace] = fromA ? [a, faceA, b, faceB] : [b, faceB, a, faceA];
  const outward = base.normals[baseFace] ?? normal;
  const rim = faceCorners(base, baseFace).map(({ at }) => at);
  let polygon = faceCorners(other, otherFace);
  rim.forEach((start, side) => {
    const end = rim[(side + 1) % rim.length] ?? start;
    const outside = end.vsub(start).cross(outward);
    outside.normalize();
    polygon = clip(polygon, outside, outside.dot(start), side);
  });
  const level = outward.dot(rim[0] ?? base.center);
  // 法線は A から B へ向ける
  const towardB = fromA ? outward.clone() : outward.negate();
  const reach = reachAlong(approach, towardB.x, towardB.y, towardB.z);
  const points = polygon.flatMap(({ id, at }) => {
    const gap = at.dot(outward) - level;
    return gap <= reach ? [contactPoint(id, at, outward, gap)] : [];
  });
  return { normal: towardB, points };
}

/** 多角形を、面 outside・x = level の内側だけに切り取る。 */
function clip(
  polygon: ReadonlyArray<ClipPoint>,
  outside: Vec3,
  level: number,
  side: number,
): Array<ClipPoint> {
  const kept: Array<ClipPoint> = [];
  polygon.forEach((point, index) => {
    const next = polygon[(index + 1) % polygon.length] ?? point;
    const from = outside.dot(point.at) - level;
    const to = outside.dot(next.at) - level;
    if (from <= 0) {
      kept.push(point);
    }
    if (from * to < 0) {
      const at = new Vec3();
      point.at.lerp(next.at, from / (from - to), at);
      // 凸の多角形が 1 つの縁を越えるのは、出る所と入る所の 2 か所だけなので、縁と向きで見分けられる
      kept.push({ id: 1000 + side * 2 + (from <= 0 ? 0 : 1), at });
    }
  });
  return kept;
}
