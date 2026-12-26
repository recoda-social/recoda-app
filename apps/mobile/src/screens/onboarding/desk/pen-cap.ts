import { Body } from "cannon-es";
import type { World } from "cannon-es";
import { Box3, Group, Quaternion, Vector2, Vector3 } from "three/webgpu";
import type { Scene } from "three/webgpu";
import { createDeskBody } from "./desk-body.ts";
import { deskBounds, holdPose, poseOf } from "./desk-item.ts";
import type { DeskItem } from "./desk-item.ts";
import type { DeskSize } from "./desk-renderer.ts";
import { addWalls } from "./desk-walls.ts";
import type { LoadedModel } from "./glb.ts";
import { arcHeight, createMotion } from "./item-motions.ts";
import type { Motion } from "./item-motions.ts";
import { createPenAction } from "./pen-action.ts";

/** 外したキャップの見えない壁の当たりの組（机の 6 つの物は 2〜64 の組を使う）。 */
const CAP_WALL_BIT = 256;
/** 外したキャップの重心（モデルの y）と、本体へ戻す時間（s）・戻すあいだに持ち上げる高さ。 */
const CAP_CENTER_Y = 0.411;
const CAP_RETURN_DURATION = 0.5;
const CAP_RETURN_LIFT = 0.15;

type CapDesk = {
  scene: Scene;
  world: World;
  items: Array<DeskItem>;
  size: () => DeskSize;
  /** item を指で持っていれば、離させる。 */
  letGo: (item: DeskItem) => void;
};

export type PenCap = {
  /** 本体から外れて、別の物として机にあるキャップ。本体に付いていれば null。 */
  loose: () => DeskItem | null;
  /** 本体へ戻っている途中か。 */
  returning: () => boolean;
  /** 戻っているキャップを dt 秒すすめる。動かしたら true。 */
  step: (dt: number) => boolean;
};

/** 万年筆のキャップを、抜いたら別の物として机に置き、戻すときは本体の抜いた位置へ寄せて付け直す。 */
export function createPenCap(desk: CapDesk, pen: DeskItem, model: LoadedModel): PenCap {
  const { scene, world, items } = desk;
  let cap: { item: DeskItem; content: Group; walls: Array<Body> } | null = null;
  let returning: Motion | null = null;

  /**
   * 抜き終えたキャップを、本体とは別の物にする。見た目はそのままの位置・向きで、キャップの重心を原点にした入れ物へ移し、
   * キャップだけの物理の体を作る。本体のキャップの当たりは外す。
   */
  const detach = (content: Group) => {
    pen.physics.enableGroup("cap", false);
    content.updateMatrixWorld(true);
    const capWorld = content.matrixWorld.clone();
    const center = new Vector3(0, CAP_CENTER_Y, 0).applyMatrix4(capWorld);
    const holder = new Group();
    const orient = new Group();
    holder.add(orient);
    holder.position.copy(center);
    holder.quaternion.copy(pen.holder.quaternion);
    scene.add(holder);
    holder.updateMatrixWorld(true);
    holder.matrixWorld
      .clone()
      .invert()
      .multiply(capWorld)
      .decompose(orient.position, orient.quaternion, orient.scale);
    content.removeFromParent();
    content.position.set(0, 0, 0);
    content.quaternion.identity();
    content.scale.setScalar(1);
    orient.add(content);
    holder.updateMatrixWorld(true);
    const physics = createDeskBody("penCap", orient);
    const { body } = physics;
    holdPose(body, center, holder.quaternion);
    world.addBody(body);
    const item: DeskItem = {
      spec: pen.spec,
      holder,
      orient,
      physics,
      halfHeight: center.z - new Box3().setFromObject(holder).min.z,
      // キャップをタップしても、本体をタップしたのと同じく、キャップを戻す
      action: {
        tap: () => action?.tap(),
        reset: () => undefined,
        changed: () => true,
        step: () => false,
      },
      home: new Vector2(center.x, center.y),
      bounds: deskBounds(body, desk.size()),
    };
    items.push(item);
    cap = { item, content, walls: addWalls(world, body, item.bounds, CAP_WALL_BIT) };
  };

  /** 本体の、抜いた位置のキャップの入れ物に、item の見た目が重なる位置・向き。 */
  const seatOf = ({ orient }: DeskItem, anchor: Group) => {
    pen.holder.updateMatrixWorld(true);
    orient.updateMatrix();
    const position = new Vector3();
    const quaternion = new Quaternion();
    anchor.matrixWorld
      .clone()
      .multiply(orient.matrix.clone().invert())
      .decompose(position, quaternion, new Vector3());
    return { position, quaternion };
  };

  /** キャップを本体へ戻し始める（持っていれば離させる）。着いたら本体に付け直す。 */
  const startReturn = () => {
    if (!cap || !action || returning) {
      return;
    }
    const { item, content, walls } = cap;
    const { body } = item.physics;
    desk.letGo(item);
    body.type = Body.KINEMATIC;
    body.wakeUp();
    const from = poseOf(body);
    returning = createMotion(
      CAP_RETURN_DURATION,
      (eased) => {
        const seat = seatOf(item, action.anchor);
        const position = from.position.clone().lerp(seat.position, eased);
        position.z += arcHeight(eased, CAP_RETURN_LIFT);
        holdPose(body, position, from.quaternion.clone().slerp(seat.quaternion, eased));
      },
      () => {
        for (const removed of [body, ...walls]) {
          world.removeBody(removed);
        }
        scene.remove(item.holder);
        items.splice(items.indexOf(item), 1);
        action.reattach(content);
        pen.physics.enableGroup("cap", true);
        cap = null;
      },
    );
  };

  const action = createPenAction(model, {
    onCapMove: (delta) => pen.physics.poseGroup("cap", delta, 0),
    detach,
    requestReturn: startReturn,
  });
  pen.action = action;

  return {
    loose: () => cap?.item ?? null,
    returning: () => returning !== null,
    step(dt) {
      if (!returning) {
        return false;
      }
      if (returning(dt)) {
        returning = null;
      }
      return true;
    },
  };
}
