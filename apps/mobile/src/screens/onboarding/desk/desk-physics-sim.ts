import { Vec3 } from "cannon-es";
import type { Body, World } from "cannon-es";
import { Group, Quaternion, Vector3 } from "three/webgpu";
import { isAwake } from "./body-shapes.ts";
import { createDeskBody } from "./desk-body.ts";
import type { DeskBody } from "./desk-body.ts";
import { DESK_COLLIDERS } from "./desk-colliders.ts";
import { addWalls } from "./desk-walls.ts";
import type { DeskBounds } from "./desk-walls.ts";
import { DeskWorld } from "./desk-world.ts";
import { Grip, stepFrame } from "./grip.ts";
import { DESK_ITEMS, DESK_VISIBLE_WIDTH, deskItemOrientation } from "./layout.ts";
import type { DeskModelKind } from "./materials.ts";

/**
 * 机の物理を、画面（desk-scene.ts）と同じ部品で動かすための道具。オラクルと、その調べ物のスクリプトが使う。
 * 描画は WebGPU が要るので持たず、物理の体だけを置く。
 */

/** 画面に見える机の幅と高さ（場面の単位）。高さは iPhone の縦横比（390 × 844 pt）。 */
export const DESK_WIDTH = DESK_VISIBLE_WIDTH;
export const DESK_HEIGHT = (DESK_WIDTH * 844) / 390;
/** 物が止まるまで進めるときの、物理の 1 歩。 */
const STEP = 1 / 120;

export type DeskSimItem = {
  kind: DeskModelKind;
  body: Body;
  /** 体の中心から底までの高さ。 */
  half: number;
  /** 壁の範囲。ノートには壁が無い。 */
  bounds: DeskBounds | null;
  /** 形をまとめて動かす・板が回れる角度を調べるための、物理の体の道具。 */
  physics: DeskBody;
  /** モデルを体に置く入れ物（向き・大きさ・中心合わせ）。体の座標とモデルの座標を行き来するのに使う。 */
  orient: Group;
};

export type DeskSim = { world: DeskWorld; items: ReadonlyArray<DeskSimItem> };

/** 画面と同じく、6 つの物を置き、ノート以外に壁を付ける。 */
export function buildDesk(): DeskSim {
  const world = new DeskWorld();
  const items: Array<DeskSimItem> = [];
  for (const spec of DESK_ITEMS) {
    const orient = new Group();
    const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spec.spin);
    orient.quaternion.copy(spin.multiply(deskItemOrientation(spec)));
    orient.scale.setScalar(spec.scale);
    // 画面（desk-scene.ts の placeOnDesk）と同じく、重心（ふつうは外接箱の中心）を体の原点にする。
    // 画面はモデルの見た目の外接箱を使うが、ここでは当たりの形の外接箱で代える
    const shape = createDeskBody(spec.kind, orient).body;
    shape.updateAABB();
    const centerOfMass = DESK_COLLIDERS[spec.kind].centerOfMass;
    const middle = new Vector3(
      (shape.aabb.lowerBound.x + shape.aabb.upperBound.x) / 2,
      (shape.aabb.lowerBound.y + shape.aabb.upperBound.y) / 2,
      (shape.aabb.lowerBound.z + shape.aabb.upperBound.z) / 2,
    );
    const center = centerOfMass
      ? new Vector3(...centerOfMass).multiplyScalar(spec.scale).applyQuaternion(orient.quaternion)
      : middle;
    orient.position.set(-center.x, -center.y, -center.z);
    const physics = createDeskBody(spec.kind, orient);
    const { body } = physics;
    body.position.set(0, 0, 0);
    body.updateAABB();
    const half = -body.aabb.lowerBound.z;
    body.position.set(
      (spec.x - 0.5) * DESK_WIDTH + center.x - middle.x,
      (0.5 - spec.y) * DESK_HEIGHT + center.y - middle.y,
      half,
    );
    world.addBody(body);
    body.updateAABB();
    const { lowerBound: low, upperBound: high } = body.aabb;
    const bounds =
      spec.kind === "notebook"
        ? null
        : {
            minX: Math.min(-DESK_WIDTH / 2, low.x),
            maxX: Math.max(DESK_WIDTH / 2, high.x),
            minY: Math.min(-DESK_HEIGHT / 2, low.y),
            maxY: Math.max(DESK_HEIGHT / 2, high.y),
          };
    if (bounds) {
      addWalls(world, body, bounds, 2 << items.length);
    }
    items.push({ kind: spec.kind, body, half, bounds, physics, orient });
  }
  return { world, items };
}

/** 動いている体の数（机と壁は数えない）。 */
function awakeCount(world: World): number {
  return world.bodies.filter(isAwake).length;
}

/** 全部の体が眠るまで進める。眠るまでにかかった時間（s）。maxSeconds で打ち切る。 */
export function settleDesk(world: World, maxSeconds: number): number {
  let time = 0;
  while (time < maxSeconds && awakeCount(world) > 0) {
    world.step(STEP);
    time += STEP;
  }
  return time;
}

export type Hold = { item: DeskSimItem; grip: Grip; loaded: boolean };

/** 指で持つ。 */
export function startHold(world: DeskWorld, item: DeskSimItem): Hold {
  const grip = new Grip(world, item.body, item.half);
  return { item, grip, loaded: grip.loaded };
}

/** 1 フレーム: 指の位置へ運ぶ。 */
export function holdFrame(
  world: DeskWorld,
  { grip }: Hold,
  x: number,
  y: number,
  fps: number,
): void {
  grip.moveTo(x, y);
  grip.aim();
  stepFrame(world, 1 / fps);
}

/** 離す。throwIt なら運んでいた速さを残し、そうでなければその場に落とす。 */
export function endHold(_world: DeskWorld, { grip }: Hold, throwIt: boolean): void {
  grip.release(throwIt);
}

/** 縦の線の上で、形ごとの [底, 上面] と、その形の体。 */
function columnSpans(
  world: World,
  x: number,
  y: number,
): Array<{ body: Body; low: number; high: number }> {
  const spans = new Map<unknown, { body: Body; low: number; high: number }>();
  world.raycastAll(
    new Vec3(x, y, 5),
    new Vec3(x, y, -0.5),
    { collisionFilterMask: 1, skipBackfaces: false, checkCollisionResponse: true },
    (hit) => {
      const { body, shape } = hit;
      if (!body || !shape || body.mass === 0) {
        return;
      }
      const z = hit.hitPointWorld.z;
      const span = spans.get(shape) ?? { body, low: z, high: z };
      span.low = Math.min(span.low, z);
      span.high = Math.max(span.high, z);
      spans.set(shape, span);
    },
  );
  return [...spans.values()];
}

/** どこにどれだけ重なったか（場面の単位）。机への沈みは、相手を desk とする。 */
export type Overlap = { depth: number; a: DeskModelKind | "desk"; b: DeskModelKind | "desk" };

/**
 * いちばん深い重なり。各体の外接箱の上に 7 × 7 の縦の線を引き、線の上で、違う体の形どうしが
 * 重なる長さと、形の底が机の面（z = 0）より下にある長さを測る。形ごとに測るので、ヘッドホンの弧の下の空きは数えない。
 */
export function deepestOverlap(sim: DeskSim): Overlap {
  const kindOf = new Map(sim.items.map((item) => [item.body, item.kind]));
  let worst: Overlap = { depth: 0, a: "desk", b: "desk" };
  for (const item of sim.items) {
    item.body.updateAABB();
    const { lowerBound: low, upperBound: high } = item.body.aabb;
    for (let i = 0; i <= 6; i += 1) {
      for (let j = 0; j <= 6; j += 1) {
        const spans = columnSpans(
          sim.world,
          low.x + ((high.x - low.x) * i) / 6,
          low.y + ((high.y - low.y) * j) / 6,
        );
        for (const span of spans) {
          if (span.body !== item.body) {
            continue;
          }
          if (-span.low > worst.depth) {
            worst = { depth: -span.low, a: item.kind, b: "desk" };
          }
          for (const other of spans) {
            if (other.body === item.body) {
              continue;
            }
            const depth = Math.min(span.high, other.high) - Math.max(span.low, other.low);
            if (depth > worst.depth) {
              worst = { depth, a: item.kind, b: kindOf.get(other.body) ?? "desk" };
            }
          }
        }
      }
    }
  }
  return worst;
}

/** 壁の外へ出た長さ（場面の単位）と、その物。 */
export type WallEscape = { depth: number; kind: DeskModelKind | null };

/** 壁のある物が、壁の外へ出た長さのうち最大のもの。 */
export function wallEscape(sim: DeskSim): WallEscape {
  let worst: WallEscape = { depth: 0, kind: null };
  for (const item of sim.items) {
    if (!item.bounds) {
      continue;
    }
    item.body.updateAABB();
    const { lowerBound: low, upperBound: high } = item.body.aabb;
    const depth = Math.max(
      item.bounds.minX - low.x,
      high.x - item.bounds.maxX,
      item.bounds.minY - low.y,
      high.y - item.bounds.maxY,
    );
    if (depth > worst.depth) {
      worst = { depth, kind: item.kind };
    }
  }
  return worst;
}
