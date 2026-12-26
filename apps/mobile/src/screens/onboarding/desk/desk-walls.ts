import { Body, Plane, Vec3 } from "cannon-es";
import type { World } from "cannon-es";
import type { Point2 } from "./body-shapes.ts";

/** 物を画面の外へ失くさないための、見えない壁。 */

/** 見えない壁の範囲（場面の単位。机の面の上の、x と y の範囲）。 */
export type DeskBounds = { minX: number; maxX: number; minY: number; maxY: number };

/** 壁を置いた体と、その壁の範囲。 */
const wallBounds = new WeakMap<Body, DeskBounds>();

/**
 * body だけが当たる、見えない壁を 4 枚置く（ほかの物は通り抜ける）。
 * 壁も物理エンジンの体にするので、押し付けられた物と壁と押す物との押し合いを、まとめて解ける
 * （位置を書き換えて戻すと、押している物の中へ押し込んでしまい、めり込む）。
 * bit は、物ごとに違う当たりの組（2 の累乗。1 は机と物の組なので使わない）。置いた壁を返す（外すとき用）。
 */
export function addWalls(world: World, body: Body, bounds: DeskBounds, bit: number): Array<Body> {
  wallBounds.set(body, bounds);
  body.collisionFilterGroup = 1 | bit;
  const { minX, maxX, minY, maxY } = bounds;
  const walls = [
    { normal: new Vec3(1, 0, 0), position: new Vec3(minX, 0, 0) },
    { normal: new Vec3(-1, 0, 0), position: new Vec3(maxX, 0, 0) },
    { normal: new Vec3(0, 1, 0), position: new Vec3(0, minY, 0) },
    { normal: new Vec3(0, -1, 0), position: new Vec3(0, maxY, 0) },
  ];
  return walls.map(({ normal, position }) => {
    const wall = new Body({
      mass: 0,
      shape: new Plane(),
      position,
      collisionFilterGroup: bit,
      collisionFilterMask: bit,
    });
    // cannon-es の平面は、自分の座標の +z を向く
    wall.quaternion.setFromVectors(new Vec3(0, 0, 1), normal);
    // 外接箱は、壁を立てる前の向きで求めてある
    wall.aabbNeedsUpdate = true;
    world.addBody(wall);
    return wall;
  });
}

/** value を min〜max に収める。範囲が無ければ（体が壁の間より大きければ）、その真ん中。 */
function clampBetween(value: number, min: number, max: number): number {
  return min > max ? (min + max) / 2 : Math.max(min, Math.min(max, value));
}

/** 体の外接箱が bounds に収まる位置のうち、target にいちばん近いもの。 */
export function keepInside(body: Body, bounds: DeskBounds, target: Point2): Point2 {
  body.updateAABB();
  const { lowerBound: low, upperBound: high } = body.aabb;
  const { x, y } = body.position;
  return {
    x: clampBetween(target.x, bounds.minX + (x - low.x), bounds.maxX - (high.x - x)),
    y: clampBetween(target.y, bounds.minY + (y - low.y), bounds.maxY - (high.y - y)),
  };
}

/** body の壁の内側に収まる位置のうち、target にいちばん近いもの（壁の無い体は target のまま）。 */
export function insideWalls(body: Body, target: Point2): Point2 {
  const bounds = wallBounds.get(body);
  return bounds ? keepInside(body, bounds, target) : target;
}
