import { Box, Cylinder, Quaternion as PhysicsQuaternion, Vec3 } from "cannon-es";
import type { Body, Shape, World } from "cannon-es";
import { Euler, Quaternion, Vector3 } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import { RollingCylinder } from "./body-shapes.ts";
import { DESK_COLLIDERS } from "./desk-colliders.ts";
import type { ColliderPart, DeskBodyKind, Triple } from "./desk-colliders.ts";
import { sweepBoard } from "./leaf-sweep.ts";
import {
  COVER_OPEN_FROM,
  COVER_PIVOT,
  COVER_TOP,
  PAGE_PIVOT_X,
  pageMaxAngle,
  restingPageZ,
  rightSurfaceZ,
} from "./notebook-leaves.ts";
import type { NotebookLeaves } from "./notebook-leaves.ts";
import { RigidBody } from "./rigid-body.ts";

/**
 * 机の物の、物理の体。当たりの形（desk-colliders.ts）に、机に置くときの向き・大きさ（orient）を掛けて、体の座標の形にする。
 * 体の原点は、物の重心（ふつうは外接箱の中心）。
 */

/** 物理の体と、その形を動かす道具。 */
export type DeskBody = {
  body: Body;
  /**
   * group の付いた形を、モデルの座標で position へ動かし、y 軸のまわりに rotationY だけ回す
   * （ペンのキャップを外すとき、ノートの表紙を開くとき）。
   */
  poseGroup: (group: string, position: Triple, rotationY: number) => void;
  /**
   * group の付いた形を、当たる・当たらないに切り替える（ノートを開いたとき、キャップを外したとき）。
   * 当たらない形は体から外す（当たらないだけの形を体に残すと、体の外接箱がその形まで広がり、
   * 外したキャップの置き場所のような、見えない所まで物があるとみなされる）。
   */
  enableGroup: (group: string, enabled: boolean) => void;
  /** group の付いた形のうち、今、体に付いているもの（オラクルが、板の当たりを見分けるのに使う）。 */
  attachedShapes: (group: string) => ReadonlyArray<Shape>;
  /**
   * group の板（ノートの表紙・ページ。group の箱）を、モデルの座標の pivot を通る y 軸のまわりに、
   * 角度 from から to へ回すとき（0 は右に閉じた向き、π は左に倒した向き。poseGroup の rotationY の符号を変えたもの）、
   * ほかの物に当たらずに回れる、to にいちばん近い角度。途中に物が無ければ to、すぐに当たるなら from。
   */
  sweepLimit: (world: World, group: string, pivot: Triple, from: number, to: number) => number;
};

type PlacedShape = {
  shape: Shape;
  part: ColliderPart;
  /** 今の置き場所（体の座標）。体から外しているあいだも持ち、付け直すときにここへ置く。 */
  offset: Vec3;
  rotation: PhysicsQuaternion;
  /** 体に付いている（当たる）か。 */
  attached: boolean;
};

/** 寝かせた円柱（万年筆）の面の数。cannon-es は円柱を多角柱として当てるので、面が多いほど重い。 */
const CYLINDER_SEGMENTS = 16;
/** 平らに置く円柱（CD）の面の数。縁の誤差は半径の 3.4%。 */
const DISC_SEGMENTS = 12;

const UP_AXIS = new Vector3(0, 1, 0);
/** 円柱の軸を、part.axis へ向ける回転（cannon-es の円柱は y 軸に沿う）。 */
const AXIS_ROTATION: Record<"x" | "y" | "z", Quaternion> = {
  x: new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2)),
  y: new Quaternion(),
  z: new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)),
};

/**
 * cannon-es の円柱は、側面を平らな面で近づけた多角形の柱になる。角を下にして寝かせると、
 * 二つの面のあいだで細かく揺れ続けて、いつまでも止まらない（眠らない）。
 * そこで、置いたときの向きで、どれか一つの側面が真下を向くよう、円柱を自分の軸のまわりに回す角度を返す。
 * 見た目の向きは変えず、当たりの形の多角形の向きだけを合わせる。
 */
function faceDownRoll(rotation: Quaternion): Quaternion {
  const down = new Vector3(0, 0, -1);
  // 円柱の軸（座標の y）は寝ているので、軸のまわりに回して真下へ向けられる
  const axis = UP_AXIS.clone().applyQuaternion(rotation);
  const target = down
    .clone()
    .sub(axis.clone().multiplyScalar(down.dot(axis)))
    .normalize();
  let best = new Quaternion();
  let bestDot = -2;
  // 側面の法線は、円柱の座標で (−sin θ, 0, cos θ)、θ = 2π (i + 0.5) / N
  const step = (Math.PI * 2) / CYLINDER_SEGMENTS;
  for (let index = 0; index < CYLINDER_SEGMENTS; index += 1) {
    const theta = step * (index + 0.5);
    const normal = new Vector3(-Math.sin(theta), 0, Math.cos(theta));
    const world = normal.clone().applyQuaternion(rotation);
    const angle = Math.atan2(axis.dot(world.clone().cross(target)), world.dot(target));
    const roll = new Quaternion().setFromAxisAngle(UP_AXIS, angle);
    const facing = normal.applyQuaternion(roll).applyQuaternion(rotation).dot(down);
    if (facing > bestDot && Math.abs(angle) <= step / 2 + 1e-6) {
      bestDot = facing;
      best = roll;
    }
  }
  return best;
}

function createShape(part: ColliderPart, scale: number): Shape {
  if (part.shape === "box") {
    const [x, y, z] = part.half;
    return new Box(new Vec3(x * scale, y * scale, z * scale));
  }
  const radius = part.radius * scale;
  if (part.axis === "x") {
    return new RollingCylinder(radius, part.halfLength * 2 * scale, CYLINDER_SEGMENTS);
  }
  const segments = part.axis === "z" ? DISC_SEGMENTS : CYLINDER_SEGMENTS;
  return new Cylinder(radius, radius, part.halfLength * 2 * scale, segments);
}

/**
 * 形の、体の座標での置き場所。group の付いた形は、その group の入れ物（モデルの座標で位置 groupPosition、
 * y 軸のまわりに groupRotationY だけ回したもの）の中に置く。
 */
function placeShape(
  part: ColliderPart,
  orient: Object3D,
  groupPosition: Triple,
  groupRotationY: number,
) {
  const groupRotation = new Quaternion().setFromAxisAngle(UP_AXIS, groupRotationY);
  const center = new Vector3(...part.center)
    .applyQuaternion(groupRotation)
    .add(new Vector3(...groupPosition))
    .multiplyScalar(orient.scale.x)
    .applyQuaternion(orient.quaternion)
    .add(orient.position);
  const local =
    part.shape === "box"
      ? new Quaternion().setFromEuler(new Euler(0, 0, part.rotationZ ?? 0))
      : AXIS_ROTATION[part.axis];
  const rotation = orient.quaternion.clone().multiply(groupRotation).multiply(local);
  if (part.shape === "cylinder" && part.axis === "y") {
    rotation.multiply(faceDownRoll(rotation));
  }
  return {
    offset: new Vec3(center.x, center.y, center.z),
    rotation: new PhysicsQuaternion(rotation.x, rotation.y, rotation.z, rotation.w),
  };
}

/**
 * 物の体を作る。orient は、モデルを机に置くときの入れ物（向き・大きさ・中心合わせ）で、
 * 体の座標はこの入れ物の親（holder）の座標と同じにする。
 */
export function createDeskBody(kind: DeskBodyKind, orient: Object3D): DeskBody {
  const { mass, surface, parts } = DESK_COLLIDERS[kind];
  const body = new RigidBody({ mass }, surface);
  const placed = parts.map((part): PlacedShape => ({
    shape: createShape(part, orient.scale.x),
    part,
    ...placeShape(part, orient, [0, 0, 0], 0),
    // 開いたノートの表紙と、左に載ったページと、めくっている途中のページの当たりは、閉じているあいだは付けない
    attached: part.group !== "open" && part.group !== "left" && part.group !== "page",
  }));
  for (const { shape, offset, rotation, attached } of placed) {
    if (attached) {
      body.addShape(shape, offset, rotation);
    }
  }
  const groupOf = (group: string) => placed.filter((entry) => entry.part.group === group);

  return {
    body,
    poseGroup(group, position, rotationY) {
      for (const entry of groupOf(group)) {
        const { offset, rotation } = placeShape(entry.part, orient, position, rotationY);
        entry.offset.copy(offset);
        entry.rotation.copy(rotation);
        const index = body.shapes.indexOf(entry.shape);
        body.shapeOffsets[index]?.copy(offset);
        body.shapeOrientations[index]?.copy(rotation);
      }
      body.updateBoundingRadius();
      body.aabbNeedsUpdate = true;
      body.wakeUp();
    },
    enableGroup(group, enabled) {
      for (const entry of groupOf(group)) {
        if (entry.attached === enabled) {
          continue;
        }
        if (enabled) {
          body.addShape(entry.shape, entry.offset, entry.rotation);
        } else {
          body.removeShape(entry.shape);
        }
        entry.attached = enabled;
        body.wakeUp();
      }
    },
    attachedShapes(group) {
      return groupOf(group).flatMap(({ attached, shape }) => (attached ? [shape] : []));
    },
    sweepLimit(world, group, pivot, from, to) {
      const board = parts.find((part) => part.group === group);
      return board?.shape === "box" ? sweepBoard(world, body, orient, board, pivot, from, to) : to;
    },
  };
}

/**
 * ノートの当たりを、表紙とページの今の様子に合わせる（開いた表紙、右に残ったページの高さ、左に載ったページ）。
 * 画面（desk-scene.ts）も、オラクル（desk-notebook-surface.oracle.test.ts）も、これでノートの当たりを置く。
 */
export function poseNotebook(physics: DeskBody, leaves: NotebookLeaves): void {
  const open = leaves.coverAngle > COVER_OPEN_FROM;
  physics.poseGroup("open", COVER_PIVOT, -leaves.coverAngle);
  physics.enableGroup("open", open);
  // 右: 上の面を、右に残ったいちばん上のページ（閉じていれば表紙）の高さへ
  physics.poseGroup("right", [0, 0, rightSurfaceZ(leaves) - COVER_TOP], 0);
  // 左: いちばん上に載ったページと一緒に置く
  if (open && leaves.resting > 0) {
    const index = leaves.resting - 1;
    physics.poseGroup(
      "left",
      [PAGE_PIVOT_X, 0, restingPageZ(index)],
      -pageMaxAngle(index, leaves.coverAngle),
    );
    physics.enableGroup("left", true);
  } else {
    physics.enableGroup("left", false);
  }
}
