import { Body, Box, ConvexPolyhedron, Cylinder, Quaternion, Vec3 } from "cannon-es";
import type { Shape } from "cannon-es";

/** 物理の体と形を読む、机の物理の共通の道具。 */

export type Point2 = { x: number; y: number };

export function isAwake(body: Body): boolean {
  return body.type === Body.DYNAMIC && body.sleepState !== Body.SLEEPING;
}

/** 箱と円柱の、頂点と面を持つ形。面（机・壁）なら null。 */
export function hullOf(shape: Shape): ConvexPolyhedron | null {
  if (shape instanceof Box) {
    return shape.convexPolyhedronRepresentation;
  }
  return shape instanceof ConvexPolyhedron ? shape : null;
}

/**
 * 転がる円柱。cannon-es の円柱は多角形の柱なので、平らな側面で立ち止まってしまう。
 * 置くたびに、側面の角が真下を向くよう軸のまわりに回し（rollDown）、本物の円と同じように転がす。
 */
export class RollingCylinder extends Cylinder {
  private readonly step: number;

  constructor(radius: number, length: number, segments: number) {
    super(radius, radius, length, segments);
    this.step = (2 * Math.PI) / segments;
  }

  /** 円柱の向き rotation を、側面の角が真下を向くまで、軸（円柱の座標の y）のまわりに回す。 */
  rollDown(rotation: Quaternion): void {
    const down = rotation.conjugate().vmult(DOWN);
    // 軸がほとんど縦なら、平らな底で立っている。側面の向きは関わらない
    if (Math.hypot(down.x, down.z) < MIN_LYING) {
      return;
    }
    // 側面の角は、円柱の座標の (−sin θ, 0, cos θ)、θ = step の整数倍にある
    const angle = Math.atan2(-down.x, down.z);
    const past = angle - Math.round(angle / this.step) * this.step;
    rotation.mult(new Quaternion().setFromAxisAngle(AXLE, -past), rotation);
  }
}
const DOWN = new Vec3(0, 0, -1);
const AXLE = new Vec3(0, 1, 0);
/** 円柱の軸が縦に近いとみなす、軸に垂直な面へ写した真下の向きの長さ。 */
const MIN_LYING = 0.1;

/** 体に付いている、頂点と面を持つ形を順に渡す。offset と orientation は、体の座標での置き場所。 */
export function eachHull(
  body: Body,
  visit: (hull: ConvexPolyhedron, offset: Vec3, orientation: Quaternion) => void,
): void {
  body.shapes.forEach((shape, index) => {
    const hull = hullOf(shape);
    const offset = body.shapeOffsets[index];
    const orientation = body.shapeOrientations[index];
    if (hull && offset && orientation) {
      visit(hull, offset, orientation);
    }
  });
}
