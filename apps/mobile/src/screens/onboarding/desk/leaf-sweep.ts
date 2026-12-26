import { Body, Vec3 } from "cannon-es";
import type { World } from "cannon-es";
import { Vector3 } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import type { ColliderPart, Triple } from "./desk-colliders.ts";
import { eachHull } from "./body-shapes.ts";

/** 板が回れる角度を調べるとき、板の厚みと縦の長さに足す余裕（モデルの単位。約 0.8 mm）。今触れている物を見分けるのに使う。 */
const SWEEP_CLEARANCE = 0.006;
/** 今触れているとみなした物でも、本当に当たるまでにこれより大きく回れるなら、そこまで回す（rad）。 */
const SWEEP_GRAZE_ANGLE = 0.05;
/** 板が物に当たる角度から、これだけ手前で止める（rad。板の先では約 0.6 mm）。 */
const SWEEP_ANGLE_MARGIN = 0.003;
/** 板の先に足す余裕（モデルの単位）。めくるページは弓なりに反り、軸から測った長さが少し伸びる。 */
const SWEEP_REACH_MARGIN = 0.08;
/** 当たりの形の辺を、板の届く範囲で切り取ったあと、調べる点（切り取った長さに対する割合）。両端は板の縁に当たる所。 */
const EDGE_SAMPLES = [0, 0.25, 0.5, 0.75, 1];

type Point3 = { x: number; y: number; z: number };

/** self 以外の動く体の、当たりの形の辺（両端の点）。点は toLocal で写す。 */
function shapeEdges(
  world: World,
  self: Body,
  toLocal: (point: Vec3) => Point3,
): Array<[Point3, Point3]> {
  const edges: Array<[Point3, Point3]> = [];
  for (const other of world.bodies) {
    if (other === self || other.type !== Body.DYNAMIC) {
      continue;
    }
    eachHull(other, (hull, offset, orientation) => {
      const corners = hull.vertices.map((vertex) =>
        toLocal(
          other.quaternion.vmult(orientation.vmult(vertex).vadd(offset)).vadd(other.position),
        ),
      );
      for (const face of hull.faces) {
        face.forEach((start, k) => {
          const end = face[(k + 1) % face.length] ?? start;
          const a = corners[start];
          const b = corners[end];
          // 辺は隣り合う 2 つの面に、逆の向きで 1 度ずつ出てくる
          if (a && b && start < end) {
            edges.push([a, b]);
          }
        });
      }
    });
  }
  return edges;
}

/**
 * 辺 a→b のうち、軸（y 軸）から reach 以内で、|y| が halfWidth 以内の部分（a を 0、b を 1 とした範囲）。無ければ null。
 * 板の縁をまたぐ長い物（万年筆）は、角も辺の途中の点も板の外にあることがあるので、縁で切り取ってから調べる。
 */
function clipToBoard(
  a: Point3,
  b: Point3,
  reach: number,
  halfWidth: number,
): { from: number; to: number } | null {
  let from = 0;
  let to = 1;
  const dy = b.y - a.y;
  if (Math.abs(dy) < 1e-9) {
    if (Math.abs(a.y) > halfWidth) {
      return null;
    }
  } else {
    const t0 = (-halfWidth - a.y) / dy;
    const t1 = (halfWidth - a.y) / dy;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  // (a + t·d) の x と z の長さが reach 以下になる t の範囲
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const square = dx * dx + dz * dz;
  const outside = a.x * a.x + a.z * a.z - reach * reach;
  if (square < 1e-12) {
    return outside > 0 || from > to ? null : { from, to };
  }
  const half = a.x * dx + a.z * dz;
  const root = half * half - square * outside;
  if (root < 0) {
    return null;
  }
  from = Math.max(from, (-half - Math.sqrt(root)) / square);
  to = Math.min(to, (-half + Math.sqrt(root)) / square);
  return from > to ? null : { from, to };
}

/** 高さ height の面が、軸から r の点に触れるときの、板と点の角度の差。 */
function touchAngle(height: number, r: number): number {
  return Math.asin(Math.max(-1, Math.min(1, height / r)));
}

/**
 * 軸（モデルの座標の pivot を通る y 軸）に付いた板 board を、角度 from から to へ回すとき、ほかの物に当たらずに回れる、
 * to にいちばん近い角度（DeskBody.sweepLimit）。
 *
 * ほかの物の形の点を、モデルの座標の、軸を含む縦の面（x と z）へ写し、点ごとに、板が触れる角度の範囲を求める。
 * 板は軸から reach まで延び、板に垂直な向き（回す前の上向き）に below〜above の厚みを持つ。
 * 角度 a の板が点 (r, θ) に触れるのは、r·sin(θ − a) が厚みの範囲に入るとき。
 * 回る向きの前にある点のうち、いちばん手前で触れる角度までしか回れない。
 * 今すでに板の厚みに入っている点は、板の前の面の側にあれば、少しも回れない（載っている物を突き抜けない）。
 * 点は、物の形の辺を板の届く範囲で切り取った部分から取る。
 */
export function sweepBoard(
  world: World,
  body: Body,
  orient: Object3D,
  board: Extract<ColliderPart, { shape: "box" }>,
  pivot: Triple,
  from: number,
  to: number,
): number {
  const reach = board.center[0] + board.half[0] + SWEEP_REACH_MARGIN;
  const halfWidth = board.half[1] + SWEEP_CLEARANCE;
  // 回れる角度は、板の本当の厚みで当たる角度から、SWEEP_ANGLE_MARGIN だけ手前にする
  // （余裕を厚みで足すと、軸の近くの点では、角度にして大きく手前で止まる）
  const below = board.center[2] - board.half[2];
  const above = board.center[2] + board.half[2];
  // 今、板に触れている（余裕 SWEEP_CLEARANCE の内にある）点は、余裕を足した厚みで見分ける
  const belowWide = below - SWEEP_CLEARANCE;
  const aboveWide = above + SWEEP_CLEARANCE;
  const middle = (belowWide + aboveWide) / 2;
  // 世界の点を、モデルの座標の、軸を原点にした位置へ写す
  const toModel = orient.quaternion.clone().invert();
  const local = new Vec3();
  const model = new Vector3();
  const edges = shapeEdges(world, body, (point) => {
    body.pointToLocalFrame(point, local);
    model.copy(local).sub(orient.position).applyQuaternion(toModel).divideScalar(orient.scale.x);
    return { x: model.x - pivot[0], y: model.y - pivot[1], z: model.z - pivot[2] };
  });

  // 回る向き（開くなら 1、閉じるなら -1）。角度の差にこれを掛けると、どちらの向きも「前が正」として比べられる
  const way = to >= from ? 1 : -1;
  const nearer = way > 0 ? Math.min : Math.max;
  let limit = to;
  const meet = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    if (r < 1e-6) {
      return;
    }
    // 軸の左下（机の上）の点は、π より少し大きい角度にする
    const angle = Math.atan2(z, x);
    const theta = angle < -Math.PI / 2 ? angle + Math.PI * 2 : angle;
    // 余裕を含めた板が、点に触れ始める角度と、触れ終わる角度（板が開くときは上の面から、閉じるときは下の面から触れる）
    const enter = theta - touchAngle(way > 0 ? aboveWide : belowWide, r);
    const leave = theta - touchAngle(way > 0 ? belowWide : aboveWide, r);
    if ((leave - from) * way < 0) {
      return;
    }
    const stop = theta - touchAngle(way > 0 ? above : below, r) - way * SWEEP_ANGLE_MARGIN;
    if ((enter - from) * way > 0) {
      limit = nearer(limit, stop);
      return;
    }
    // 今触れている点。板の後ろの面の側にあれば、板は離れていくだけなので、止めない
    const side = r * Math.sin(theta - from);
    if ((side - middle) * way < 0) {
      return;
    }
    // 触れているとみなした点でも、本当の厚みで当たる角度がこれより先なら、板の端をかすめているだけなので、そこまで回す
    const grazing = Math.min(SWEEP_GRAZE_ANGLE, (2 * SWEEP_CLEARANCE) / r + SWEEP_ANGLE_MARGIN);
    limit = nearer(limit, (stop - from) * way > grazing ? stop : from);
  };
  for (const [a, b] of edges) {
    const inside = clipToBoard(a, b, reach, halfWidth);
    if (inside) {
      for (const sample of EDGE_SAMPLES) {
        const t = inside.from + (inside.to - inside.from) * sample;
        meet(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      }
    }
  }
  return way > 0 ? Math.max(from, limit) : Math.min(from, limit);
}
