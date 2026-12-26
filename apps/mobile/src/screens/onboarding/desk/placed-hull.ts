import { Box, Quaternion, Vec3 } from "cannon-es";
import type { Body, ConvexPolyhedron, Shape } from "cannon-es";
import { RollingCylinder, hullOf } from "./body-shapes.ts";

/**
 * 体の形を、世界の座標に置いたもの。外接箱（rigid-body.ts）・接点（collide.ts）・下にある物の高さ（support-height.ts）が、
 * 同じものを使う。体が動いたときに 1 度だけ置き直すので、眠っている物には計算がかからない。
 */

/** 世界に置いた、凸の多面体。角・面の法線・辺の向きを、世界の座標で持つ。 */
export class PlacedHull {
  readonly source: ConvexPolyhedron;
  readonly center = new Vec3();
  readonly corners: Array<Vec3>;
  readonly normals: Array<Vec3>;
  /** 向きの違う面の法線（向かい合う面は 1 つにまとめる）の、normals での番号。 */
  readonly axes: Array<number> = [];
  /** 箱なら、axes の順に、その向きの箱の半分の長さ。 */
  readonly halfAlong: ReadonlyArray<number> | null;
  /** 向きの違う辺ごとの、世界の向きと、その向きの辺（角の番号の組）。 */
  readonly edges: Array<{ local: Vec3; direction: Vec3; pairs: Array<[number, number]> }> = [];
  readonly low = new Vec3();
  readonly high = new Vec3();

  constructor(source: ConvexPolyhedron, half: Vec3 | null) {
    this.source = source;
    this.corners = source.vertices.map(() => new Vec3());
    this.normals = source.faceNormals.map(() => new Vec3());
    source.faceNormals.forEach((normal, index) => {
      if (!this.axes.some((axis) => isParallel(source.faceNormals[axis], normal))) {
        this.axes.push(index);
      }
    });
    // cannon-es の Box の面は、z・y・x の順に並ぶとは限らないので、向きを法線から取る
    this.halfAlong =
      half &&
      this.axes.map((axis) => {
        const { x, y, z } = source.faceNormals[axis] ?? Vec3.ZERO;
        return Math.abs(x) * half.x + Math.abs(y) * half.y + Math.abs(z) * half.z;
      });
    for (const face of source.faces) {
      face.forEach((start, k) => {
        const end = face[(k + 1) % face.length] ?? start;
        const a = source.vertices[start];
        const b = source.vertices[end];
        // 辺は隣り合う 2 つの面に、逆の向きで 1 度ずつ出てくる
        if (!a || !b || start > end) {
          return;
        }
        const local = b.vsub(a).unit();
        const same = this.edges.find((edge) => isParallel(edge.local, local));
        if (same) {
          same.pairs.push([start, end]);
        } else {
          this.edges.push({ local, direction: new Vec3(), pairs: [[start, end]] });
        }
      });
    }
  }

  place(position: Vec3, rotation: Quaternion): void {
    const { source, center, corners, normals, edges, low, high } = this;
    center.copy(position);
    low.set(Infinity, Infinity, Infinity);
    high.set(-Infinity, -Infinity, -Infinity);
    corners.forEach((corner, index) => {
      rotation.vmult(source.vertices[index] ?? Vec3.ZERO, corner);
      corner.vadd(position, corner);
      extend(low, high, corner, corner);
    });
    normals.forEach((normal, index) => {
      rotation.vmult(source.faceNormals[index] ?? Vec3.ZERO, normal);
    });
    for (const { local, direction } of edges) {
      rotation.vmult(local, direction);
    }
  }
}

/** 範囲 low〜high を、from〜to も入るように広げる。 */
export function extend(low: Vec3, high: Vec3, from: Vec3, to: Vec3): void {
  low.set(Math.min(low.x, from.x), Math.min(low.y, from.y), Math.min(low.z, from.z));
  high.set(Math.max(high.x, to.x), Math.max(high.y, to.y), Math.max(high.z, to.z));
}

function isParallel(a: Vec3 | undefined, b: Vec3): boolean {
  return a !== undefined && Math.abs(a.dot(b)) > 1 - 1e-6;
}

/** 体の形を置いたときの、体の位置と向き。 */
type Placement = {
  position: Vec3;
  rotation: Quaternion;
  /** 体の形の順。面（机・壁）は null。 */
  hulls: ReadonlyArray<PlacedHull | null>;
};

const placements = new WeakMap<Body, Placement>();
const hulls = new WeakMap<Shape, PlacedHull>();
const placedAt = new Vec3();
const placedRotation = new Quaternion();

/**
 * 体の形を、今の位置と向きで世界に置いたもの。前に置いたときから、体も、体の中の形の置き場所
 * （変えた側が aabbNeedsUpdate を立てる）も変わっていなければ、そのまま返す。
 */
export function placedHulls(body: Body): Placement["hulls"] {
  const { position, quaternion } = body;
  const last = placements.get(body);
  if (
    last &&
    !body.aabbNeedsUpdate &&
    isSame(last.position, position) &&
    isSame(last.rotation, quaternion) &&
    last.rotation.w === quaternion.w
  ) {
    return last.hulls;
  }
  const placed = body.shapes.map((shape, index) => {
    const offset = body.shapeOffsets[index];
    const orientation = body.shapeOrientations[index];
    const source = hullOf(shape);
    if (!source || !offset || !orientation) {
      return null;
    }
    const hull =
      hulls.get(shape) ?? new PlacedHull(source, shape instanceof Box ? shape.halfExtents : null);
    hulls.set(shape, hull);
    quaternion.mult(orientation, placedRotation);
    if (shape instanceof RollingCylinder) {
      shape.rollDown(placedRotation);
    }
    quaternion.vmult(offset, placedAt);
    placedAt.vadd(position, placedAt);
    hull.place(placedAt, placedRotation);
    return hull;
  });
  placements.set(body, {
    position: position.clone(),
    rotation: quaternion.clone(),
    hulls: placed,
  });
  return placed;
}

type Triple = { x: number; y: number; z: number };

function isSame(a: Triple, b: Triple): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}
