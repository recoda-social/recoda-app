import { Body, Mat3, Quaternion, Vec3 } from "cannon-es";
import type { BodyOptions } from "cannon-es";
import { eachHull } from "./body-shapes.ts";
import { AIR_DRAG } from "./desk-units.ts";
import { extend, placedHulls } from "./placed-hull.ts";

/** 物の表面の性質。2 つの物が触れ合うときの値は、contact-solver.ts が両方から決める。 */
export type Surface = {
  /** 摩擦の強さ。2 つの物の積の平方根が、その組の摩擦係数になる。 */
  friction: number;
  /** はね返りの強さ（0〜1）。2 つの物の大きい方を使う。 */
  restitution: number;
  /** 転がりにくさ（場面の単位の長さ）。接点がこの長さだけずれた分の力で、転がりを止める。 */
  rollingResistance: number;
};

/**
 * 形から慣性を求める、重さのある体。cannon-es の Body は、慣性を外接箱で近づけ、体の座標の軸に沿うとみなす。
 * ここでは、当たりの形（凸の多面体）の中身が一様だとして、体積の積分から慣性の行列を求める。
 * 輪になったヘッドホンも、机の上で回して置いたノートも、本当の回りにくさになる。
 */
export class RigidBody extends Body {
  readonly surface: Surface;
  /** ほとんど動いていない時間（s）と、その間のはじめの位置・向き。 */
  restTime = 0;
  private readonly restPosition = new Vec3();
  private readonly restRotation = new Quaternion();
  private readonly inverseInertia = new Mat3();
  /** 体の座標の x・y・z の向きから見た、外接箱の広さ。空気を押す面とみなす。 */
  private readonly panels = new Vec3();

  constructor(options: BodyOptions, surface: Surface) {
    super(options);
    this.surface = surface;
  }

  /** 体の座標での、慣性の行列の逆行列を求め直す（形を足し引きするたびに cannon-es が呼ぶ）。 */
  override updateMassProperties(): void {
    this.invMass = this.mass > 0 ? 1 / this.mass : 0;
    // 親の構築中に呼ばれたときは、まだ形も行列も無い
    if (this.inverseInertia && this.shapes.length > 0) {
      inertiaOf(this).reverse(this.inverseInertia);
      this.updateInertiaWorld();
      panelsOf(this, this.panels);
    }
  }

  /** 世界の軸に沿う外接箱。世界に置いた形から求める（接点を調べるときと同じものなので、2 度計算しない）。 */
  override updateAABB(): void {
    const { lowerBound: low, upperBound: high } = this.aabb;
    low.set(Infinity, Infinity, Infinity);
    high.set(-Infinity, -Infinity, -Infinity);
    for (const hull of placedHulls(this)) {
      if (hull) {
        extend(low, high, hull.low, hull.high);
      }
    }
    this.aabbNeedsUpdate = false;
  }

  /**
   * ほとんど動いていない時間を数える。体のどこも、はじめの場所から distance より動いていなければ、dt を足す。
   * 一瞬の速さは接点の計算で細かく揺れるので、実際に動いた長さで見分ける。
   */
  countRest(distance: number, dt: number): void {
    const { x, y, z, w } = this.restRotation;
    const { quaternion: q } = this;
    const turned = 2 * Math.acos(Math.min(1, Math.abs(q.x * x + q.y * y + q.z * z + q.w * w)));
    const moved = this.position.distanceTo(this.restPosition) + turned * this.boundingRadius;
    if (moved < distance) {
      this.restTime += dt;
      return;
    }
    this.restTime = 0;
    this.restPosition.copy(this.position);
    this.restRotation.copy(q);
  }

  /** 空気の抵抗（速さの 2 乗に比例）で、体の面に垂直な速さを落とす。軽くて広いメモや CD は、ふわりと落ちる。 */
  dragThroughAir(velocity: { vx: number; vy: number; vz: number }, h: number): void {
    const local = this.quaternion
      .conjugate()
      .vmult(new Vec3(velocity.vx, velocity.vy, velocity.vz));
    const slowed = (speed: number, area: number) =>
      speed / (1 + AIR_DRAG * area * Math.abs(speed) * this.invMass * h);
    local.set(
      slowed(local.x, this.panels.x),
      slowed(local.y, this.panels.y),
      slowed(local.z, this.panels.z),
    );
    const world = this.quaternion.vmult(local);
    velocity.vx = world.x;
    velocity.vy = world.y;
    velocity.vz = world.z;
  }

  override updateInertiaWorld(): void {
    if (!this.inverseInertia) {
      return;
    }
    const rotation = new Mat3();
    rotation.setRotationFromQuaternion(this.quaternion);
    rotation.mmult(this.inverseInertia).mmult(rotation.transpose(), this.invInertiaWorld);
  }
}

/** 形の中身が一様だとしたときの、体の原点（重心）のまわりの慣性の行列。 */
function inertiaOf(body: Body): Mat3 {
  let volume = 0;
  // ∫ x x^T dV（対称なので 6 つ: xx, yy, zz, xy, xz, yz）
  let xx = 0;
  let yy = 0;
  let zz = 0;
  let xy = 0;
  let xz = 0;
  let yz = 0;
  eachHull(body, (hull, offset, orientation) => {
    const corners = hull.vertices.map((vertex) => orientation.vmult(vertex).vadd(offset));
    for (const face of hull.faces) {
      const a = corners[face[0] ?? 0] ?? Vec3.ZERO;
      for (let k = 1; k < face.length - 1; k += 1) {
        const b = corners[face[k] ?? 0] ?? Vec3.ZERO;
        const c = corners[face[k + 1] ?? 0] ?? Vec3.ZERO;
        // 原点と三角形が作る四面体の体積（向きの付いた値。面を一周して足すと、形の体積になる）
        const part = a.dot(b.cross(c)) / 6;
        const sum = a.vadd(b).vadd(c);
        volume += part;
        const product = (p: "x" | "y" | "z", q: "x" | "y" | "z") =>
          (part / 20) * (a[p] * a[q] + b[p] * b[q] + c[p] * c[q] + sum[p] * sum[q]);
        xx += product("x", "x");
        yy += product("y", "y");
        zz += product("z", "z");
        xy += product("x", "y");
        xz += product("x", "z");
        yz += product("y", "z");
      }
    }
  });
  const density = body.mass / volume;
  return new Mat3(
    [yy + zz, -xy, -xz, -xy, xx + zz, -yz, -xz, -yz, xx + yy].map((value) => value * density),
  );
}

/** 体の座標での外接箱の、x・y・z の向きの面の広さ。 */
function panelsOf(body: Body, target: Vec3): void {
  const low = new Vec3(Infinity, Infinity, Infinity);
  const high = low.negate();
  eachHull(body, (hull, offset, orientation) => {
    for (const vertex of hull.vertices) {
      const { x, y, z } = orientation.vmult(vertex).vadd(offset);
      low.set(Math.min(low.x, x), Math.min(low.y, y), Math.min(low.z, z));
      high.set(Math.max(high.x, x), Math.max(high.y, y), Math.max(high.z, z));
    }
  });
  const { x, y, z } = high.vsub(low);
  target.set(y * z, x * z, x * y);
}
