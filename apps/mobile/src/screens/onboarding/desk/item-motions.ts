import { Body } from "cannon-es";
import { Quaternion, Vector3 } from "three/webgpu";
import { holdPose, poseOf, stopBody } from "./desk-item.ts";
import type { DeskItem } from "./desk-item.ts";
import { clamp01, easeInOutCubic } from "./easing.ts";

/** 物理に任せず、決まった道筋で机の物を動かす動き（リセット・裏返ったノートを戻す・キャップを戻す・退避）。 */

/** dt 秒すすめる。終わったら true。 */
export type Motion = (dt: number) => boolean;

/** duration 秒かけて、進み具合（緩急を付けた 0〜1）を apply に渡し、着いたら finish を呼ぶ動き。 */
export function createMotion(
  duration: number,
  apply: (eased: number) => void,
  finish: () => void,
): Motion {
  let time = 0;
  return (dt) => {
    time += dt;
    const progress = Math.min(1, time / duration);
    apply(easeInOutCubic(progress));
    if (progress < 1) {
      return false;
    }
    finish();
    return true;
  };
}

/** 弓なりに持ち上げる高さ。両端で 0、真ん中で height。 */
export function arcHeight(eased: number, height: number): number {
  return Math.sin(Math.PI * eased) * height;
}

/** リセットで戻す時間（s）と、戻すあいだに持ち上げる高さ。 */
const RESET_DURATION = 0.8;
const RESET_LIFT = 0.35;

/** すべての物を、はじめに置いた位置と向きへ、少し持ち上げながら戻す。 */
export function createReset(items: ReadonlyArray<DeskItem>): Motion {
  const moves = items.map(({ physics: { body }, home, halfHeight }) => {
    // 戻すあいだは物理の計算から外す（位置は holdPose で決める）
    body.type = Body.KINEMATIC;
    body.wakeUp();
    return { body, from: poseOf(body), home: new Vector3(home.x, home.y, halfHeight) };
  });
  return createMotion(
    RESET_DURATION,
    (eased) => {
      for (const { body, from, home } of moves) {
        const position = from.position.clone().lerp(home, eased);
        position.z += arcHeight(eased, RESET_LIFT);
        holdPose(body, position, from.quaternion.clone().slerp(new Quaternion(), eased));
      }
    },
    () => {
      for (const { body } of moves) {
        body.type = Body.DYNAMIC;
        body.sleep();
      }
    },
  );
}

/** 裏返ったノートを表に戻す時間（秒）と、そのとき浮かせる高さ。 */
const RIGHTING_DURATION = 0.9;
const RIGHTING_LIFT = 0.12;
/** ノートの、背の縁・小口の縁（モデルの x）と、表紙の面（モデルの z）。当たりの箱（中心 0.711、半分 0.769、厚み 0.089）から。 */
const NOTEBOOK_SPINE_X = 0.711 - 0.769;
const NOTEBOOK_FORE_EDGE_X = 0.711 + 0.769;
const NOTEBOOK_COVER_Z = 0.089;

/**
 * 裏返ったノートを表に戻す。背表紙の側を持ち上げ、小口（背と反対の縁）の机に着いた辺を軸に半回転させて、
 * 反対側へ表向きに置く。表に戻すあいだは物理の計算から外し、終わったら物理に返す。
 * 裏返っていなければ null（いつものタップ）。
 */
export function createRighting({ orient, physics: { body }, action }: DeskItem): Motion | null {
  const { position: start, quaternion } = poseOf(body);
  const coverNormal = new Vector3(0, 0, 1)
    .applyQuaternion(orient.quaternion)
    .applyQuaternion(quaternion);
  if (coverNormal.z > -0.3) {
    return null;
  }
  // 開いていた表紙とページは閉じる
  action?.reset();
  orient.updateMatrix();
  const toWorld = (x: number, y: number) =>
    new Vector3(x, y, NOTEBOOK_COVER_Z)
      .applyMatrix4(orient.matrix)
      .applyQuaternion(quaternion)
      .add(start);
  // 小口の、机に着いている辺（裏返っているので、表紙の面が下）
  const pivot = toWorld(NOTEBOOK_FORE_EDGE_X, 0);
  const axis = toWorld(NOTEBOOK_FORE_EDGE_X, 1).sub(pivot).setZ(0).normalize();
  // 背表紙の側が先に上がる向きに回す
  const towardSpine = toWorld(NOTEBOOK_SPINE_X, 0).sub(pivot);
  if (new Vector3().crossVectors(axis, towardSpine).z < 0) {
    axis.negate();
  }
  const offset = start.clone().sub(pivot);
  body.type = Body.KINEMATIC;
  stopBody(body);
  // 眠ったままだと、場面が「動く物は無い」とみなし、回る様子を描かない
  body.wakeUp();
  return createMotion(
    RIGHTING_DURATION,
    (eased) => {
      const turn = new Quaternion().setFromAxisAngle(axis, Math.PI * eased);
      const position = offset.clone().applyQuaternion(turn).add(pivot);
      // 小口を少し浮かせて、机をこすらずに返す
      position.z += arcHeight(eased, RIGHTING_LIFT);
      holdPose(body, position, turn.multiply(quaternion));
    },
    () => {
      body.type = Body.DYNAMIC;
      body.wakeUp();
    },
  );
}

/** 机の上の物を、画面の外へ退避させる・戻す動き。進み具合は 0 が机の上、1 が画面の外。 */
export type Retreat = {
  /** 退避中・退避済みか（物に触れられない）。 */
  active: () => boolean;
  /** 向きを変える。delayMs がたってから動き始める。すでにその向きなら false。 */
  aim: (retreating: boolean, delayMs: number) => boolean;
  /**
   * 今の時刻まで進め、物を画面の中心から外側へ押し出す割合を返す。
   * drawn は、この動きのために描き直すか（待っているあいだも、動き出すフレームを逃さないよう描き続ける）。
   */
  advance: (now: number) => { progress: number; shifted: boolean; drawn: boolean };
};

/** 動きの長さと緩急は「元に戻す」と揃える。 */
export function createRetreat(reducedMotion: boolean): Retreat {
  let target: 0 | 1 = 0;
  let from = 0;
  let progress = 0;
  let start = 0;
  return {
    active: () => target === 1 || progress > 0,
    aim(retreating, delayMs) {
      const next = retreating ? 1 : 0;
      if (next === target) {
        return false;
      }
      target = next;
      from = progress;
      start = performance.now() + (reducedMotion ? 0 : Math.max(0, delayMs));
      return true;
    },
    advance(now) {
      const before = progress;
      const pending = progress !== target;
      if (pending && reducedMotion) {
        progress = target;
      } else if (pending && now >= start) {
        const t = clamp01((now - start) / (RESET_DURATION * 1000));
        progress = t >= 1 ? target : from + (target - from) * easeInOutCubic(t);
      }
      return {
        progress,
        shifted: progress > 0 || before > 0,
        drawn: progress !== before || (pending && now < start),
      };
    },
  };
}
