import type { Body } from "cannon-es";
import { Box3, Group, Quaternion, Vector2, Vector3 } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import type { DeskAction } from "./desk-action.ts";
import { createDeskBody } from "./desk-body.ts";
import type { DeskBody } from "./desk-body.ts";
import { DESK_COLLIDERS } from "./desk-colliders.ts";
import { visibleHeight } from "./desk-renderer.ts";
import type { DeskSize } from "./desk-renderer.ts";
import type { DeskBounds } from "./desk-walls.ts";
import { DESK_VISIBLE_WIDTH, deskItemOrientation } from "./layout.ts";
import type { DeskItemSpec } from "./layout.ts";

/** 机に置いた 1 つの物。見た目（three.js）と、物理の体（cannon-es）を結ぶ。 */
export type DeskItem = {
  spec: DeskItemSpec;
  /** 物理の体の位置と向きをそのまま写す入れ物。原点は重心。 */
  holder: Group;
  /** モデルを机に置く向き・大きさ・中心合わせ。 */
  orient: Group;
  physics: DeskBody;
  /** 机に置いたときの、体の原点から底までの高さ。 */
  halfHeight: number;
  /** タップしたときの動き。 */
  action: DeskAction | null;
  home: Vector2;
  /**
   * 体の外接箱が出てよい範囲（机の xy）。画面の内側に、はじめに置いた位置（端からはみ出して置いた物の分）を足したもの。
   * 転がったり、飛ばされたりしても、ここから外へは出さない（画面の外へ消えて触れなくなるのを防ぐ）。
   */
  bounds: DeskBounds;
};

/**
 * モデルを寝かせて机の上に置く。重心（ふつうは外接箱の中心）を入れ物の原点にし、
 * いちばん低い点が机の面（z = 0）に触れる高さに入れ物を置く。物理の体も同じ位置・形で作る。
 */
export function placeOnDesk(spec: DeskItemSpec, model: Object3D, size: DeskSize): DeskItem {
  const orient = new Group();
  const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), spec.spin);
  orient.quaternion.copy(spin.multiply(deskItemOrientation(spec)));
  orient.scale.setScalar(spec.scale);
  orient.add(model);
  orient.updateMatrixWorld(true);
  const box = new Box3().setFromObject(orient);
  const { centerOfMass } = DESK_COLLIDERS[spec.kind];
  const middle = box.getCenter(new Vector3());
  const center = centerOfMass
    ? new Vector3(...centerOfMass).applyMatrix4(orient.matrixWorld)
    : middle;
  orient.position.copy(center).negate();
  const halfHeight = center.z - box.min.z;

  // 見た目は物理の体の位置と向きだけで決める（見た目だけ傾けたり浮かせたりすると、載っている物や隣の物と食い違い、めり込んで見える）
  const holder = new Group();
  holder.add(orient);
  // spec の位置は、見た目の真ん中の位置。原点は重心なので、その分だけずらす
  const home = new Vector2(
    (spec.x - 0.5) * DESK_VISIBLE_WIDTH + center.x - middle.x,
    (0.5 - spec.y) * visibleHeight(size, DESK_VISIBLE_WIDTH) + center.y - middle.y,
  );
  holder.position.set(home.x, home.y, halfHeight);
  const physics = createDeskBody(spec.kind, orient);
  physics.body.position.set(home.x, home.y, halfHeight);
  // ノートは大きく、端からはみ出して置くのが自然なので、外接箱が画面を半分越えて出られるようにする
  // （中心は画面の内側に残るので、触れなくならない）
  const bounds =
    spec.kind === "notebook"
      ? overhangingBounds(physics.body, size)
      : deskBounds(physics.body, size);
  return { spec, holder, orient, physics, halfHeight, action: null, home, bounds };
}

/** 画面の内側に、体の今の外接箱（はじめから端にはみ出している分）を足した範囲。 */
export function deskBounds(body: Body, size: DeskSize): DeskBounds {
  body.updateAABB();
  const { lowerBound: low, upperBound: high } = body.aabb;
  const halfWidth = DESK_VISIBLE_WIDTH / 2;
  const halfHeight = visibleHeight(size, DESK_VISIBLE_WIDTH) / 2;
  return {
    minX: Math.min(-halfWidth, low.x),
    maxX: Math.max(halfWidth, high.x),
    minY: Math.min(-halfHeight, low.y),
    maxY: Math.max(halfHeight, high.y),
  };
}

/** 画面の外へ、体の今の外接箱の半分まで出られる範囲。 */
function overhangingBounds(body: Body, size: DeskSize): DeskBounds {
  body.updateAABB();
  const { lowerBound: low, upperBound: high } = body.aabb;
  const reachX = DESK_VISIBLE_WIDTH / 2 + (high.x - low.x) / 2;
  const reachY = visibleHeight(size, DESK_VISIBLE_WIDTH) / 2 + (high.y - low.y) / 2;
  return { minX: -reachX, maxX: reachX, minY: -reachY, maxY: reachY };
}

/** object を含む机の物。無ければ null。 */
export function itemOf(object: Object3D, items: ReadonlyArray<DeskItem>): DeskItem | null {
  for (let current: Object3D | null = object; current; current = current.parent) {
    const found = items.find((item) => item.holder === current);
    if (found) {
      return found;
    }
  }
  return null;
}

/** 物の外接箱の、いま画面に描いている所（退避の動きで、見た目は体の位置から離れる）。 */
export function shownBox({ holder, physics: { body } }: DeskItem): Box3 {
  if (body.aabbNeedsUpdate) {
    body.updateAABB();
  }
  const { lowerBound: low, upperBound: high } = body.aabb;
  const { x, y, z } = body.position;
  return new Box3(new Vector3(low.x, low.y, low.z), new Vector3(high.x, high.y, high.z)).translate(
    new Vector3(-x, -y, -z).add(holder.position),
  );
}

/** 体の動きを止める。 */
export function stopBody(body: Body): void {
  body.velocity.setZero();
  body.angularVelocity.setZero();
}

/** 体を、position と quaternion の姿で止める。 */
export function holdPose(body: Body, position: Vector3, quaternion: Quaternion): void {
  body.position.set(position.x, position.y, position.z);
  body.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
  stopBody(body);
}

type ItemPose = { position: Vector3; quaternion: Quaternion };

/** 体の今の位置と向き（three.js の値にした写し）。 */
export function poseOf(body: Body): ItemPose {
  return {
    position: new Vector3().copy(body.position),
    quaternion: new Quaternion().copy(body.quaternion),
  };
}
