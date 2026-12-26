import { Quaternion, Vec3 } from "cannon-es";
import type { Body } from "cannon-es";
import type { Mover } from "./contact-solver.ts";
import type { Point2 } from "./body-shapes.ts";
import { MAX_ANGULAR_SPEED } from "./desk-units.ts";
import { insideWalls } from "./desk-walls.ts";

/**
 * 物を持つ指。持った物も重さのある体のままで、指は、力に上限のあるモーターとして物を目標へ引く。
 * 何にも触れていなければ、描くフレームの終わりに目標へ着く。何かに触れたら、手で押すほどの力までしか出さないので、
 * 軽い物は押しのけ、重い物や壁には押し返され、めり込まない。
 * 持った物の上に載った物は、摩擦だけで付いてくる。だから、ゆっくり運ぶと上の物も一緒に運ばれ、急に止めると慣性で前へ滑り、
 * 振ると振り落とされる。素早く引き抜くと、上の物はその場に残って机へ落ちる。
 */

/** 何かに触れているときの、目標までの距離に掛ける速さ（1/s）。高さは、いつもこの速さで追う。 */
const FOLLOW_RATE = 22;
/** 横に運ぶ速さの上限（場面の単位/s。約 2.7 m/s と、触れているときの約 1.8 m/s）。 */
const MAX_FREE_SPEED = 18;
const MAX_BLOCKED_SPEED = 12;
/** 上げる・下ろす速さの上限。 */
const MAX_RISE_SPEED = 8;
const MAX_LOWER_SPEED = 1.4;
/** 触れているときに、指が物に出せる加速度の上限（場面の単位/s²。約 60 m/s²）。 */
const MAX_ACCELERATION = 400;
/**
 * 触れている物を越えるために持ち上げているあいだの、横の加速度の上限。
 * 横へ強く押し付けたままだと、その摩擦で上がれない。人も、まず持ち上げてから越える。
 */
const MAX_LIFTING_ACCELERATION = 60;
/** 目標の高さまでこれより残っていれば、持ち上げている途中とみなす（場面の単位。約 3 mm）。 */
const LIFTING = 0.02;
/** 持った物を水平に戻す速さ（1/s）と、回す加速度の上限（rad/s²）。 */
const LEVEL_RATE = 12;
const MAX_ANGULAR_ACCELERATION = 2000;
/** 離したときに残す速さは、この時間（s）でならした速さにする（指の知らせは、フレームごとに間隔が揺れる）。 */
const THROW_SMOOTHING = 1 / 22;
/** これより遅ければ、運ぶ向きを変えない（場面の単位/s）。止めた指の細かな揺れで、向きが変わるのを防ぐ。 */
const HEADING_SPEED = 0.05;

export class Hand {
  readonly body: Body;
  /** 体を運ぶ先。 */
  readonly target = new Vec3();
  /** 目標に着くまでの時間（s）。描くフレームの終わりまでの残り。 */
  arriveIn = 0;
  /** ならした横の速さ。離したときに残す。 */
  readonly carried: Point2 = { x: 0, y: 0 };

  /** 最後に運んでいた向き（長さ 1）。止めても覚えておく。運び始める前は 0。 */
  readonly heading: Point2 = { x: 0, y: 0 };
  /** 速さが落ちていく割合（1/s）。速くなっているか、同じ速さなら 0。 */
  private slowing = 0;

  constructor(body: Body) {
    this.body = body;
    this.target.copy(body.position);
  }

  /** 1 歩のあいだ、mover を目標へ引く力。isBlocked は、何かに行く手をふさがれているか。 */
  pull(mover: Mover, isBlocked: () => boolean): (h: number) => void {
    const { body } = this;
    const { dx, dy, distance, freeRate, rise } = this.plan();
    const blockedRate = Math.min(FOLLOW_RATE, MAX_BLOCKED_SPEED / distance);
    const lifting = this.target.z - body.position.z > LIFTING;
    const sideways = lifting ? MAX_LIFTING_ACCELERATION : MAX_ACCELERATION;
    const level = levelingSpin(body);
    return (h) => {
      const blocked = isBlocked();
      const rate = blocked ? blockedRate : freeRate;
      const x = dx * rate - mover.vx;
      const y = dy * rate - mover.vy;
      const z = rise - mover.vz;
      const across = blocked ? shareWithin(Math.hypot(x, y), sideways * h) : 1;
      mover.vx += x * across;
      mover.vy += y * across;
      mover.vz += z * (blocked ? shareWithin(Math.abs(z), MAX_ACCELERATION * h) : 1);
      const wx = level.x - mover.wx;
      const wy = level.y - mover.wy;
      const wz = level.z - mover.wz;
      const turn = shareWithin(Math.hypot(wx, wy, wz), MAX_ANGULAR_ACCELERATION * h);
      mover.wx += wx * turn;
      mover.wy += wy * turn;
      mover.wz += wz * turn;
    };
  }

  /** 何にも触れなければ、次の dt 秒で指が物を動かす向きと長さ。 */
  stride(dt: number): Vec3 {
    const { dx, dy, freeRate, rise } = this.plan();
    return new Vec3(dx * freeRate * dt, dy * freeRate * dt, rise * dt);
  }

  /** 目標までの横のずれと、何にも触れていないときに、それに掛ける速さ（1/s）。それと、上げる・下ろす速さ。 */
  private plan() {
    const { body, target, arriveIn } = this;
    // 壁の外を指しても、体の外接箱が壁の内に収まる位置までしか向かわない
    const goal = insideWalls(body, target);
    const dx = goal.x - body.position.x;
    const dy = goal.y - body.position.y;
    const distance = Math.max(Math.hypot(dx, dy), 1e-9);
    return {
      dx,
      dy,
      distance,
      freeRate: Math.min(1 / Math.max(arriveIn, 1e-3), MAX_FREE_SPEED / distance),
      rise: Math.max(
        -MAX_LOWER_SPEED,
        Math.min(MAX_RISE_SPEED, (target.z - body.position.z) * FOLLOW_RATE),
      ),
    };
  }

  /** 運んだ速さをならして覚える。 */
  follow(dt: number): void {
    const before = speedOf(this.carried);
    const share = 1 - Math.exp(-dt / THROW_SMOOTHING);
    this.carried.x += (this.body.velocity.x - this.carried.x) * share;
    this.carried.y += (this.body.velocity.y - this.carried.y) * share;
    const speed = speedOf(this.carried);
    this.slowing = Math.max(0, (1 - speed / Math.max(before, 1e-9)) / dt);
    if (speed > HEADING_SPEED) {
      this.heading.x = this.carried.x / speed;
      this.heading.y = this.carried.y / speed;
    }
  }

  /** 今の動きを続けたら、time 秒で進む長さ。減速していれば、同じ割合で減速し続けて止まるとみなす。 */
  glide(time: number): number {
    const { carried, slowing } = this;
    return speedOf(carried) * (slowing > 1e-3 ? (1 - Math.exp(-slowing * time)) / slowing : time);
  }
}

function speedOf({ x, y }: Point2): number {
  return Math.hypot(x, y);
}

/** 長さ length を limit に収める割合。 */
function shareWithin(length: number, limit: number): number {
  return length > limit ? limit / length : 1;
}

/** 体の回転を、机の上で回した向き（z 軸のまわり）を保ったまま、水平の姿へ戻す角速度。 */
function levelingSpin({ quaternion }: Body): Vec3 {
  const forward = quaternion.vmult(new Vec3(1, 0, 0));
  const yaw = Math.atan2(forward.y, forward.x);
  const error = new Quaternion()
    .setFromAxisAngle(new Vec3(0, 0, 1), yaw)
    .mult(quaternion.conjugate());
  const sign = error.w < 0 ? -1 : 1;
  const sine = Math.hypot(error.x, error.y, error.z);
  if (sine < 1e-6) {
    return new Vec3();
  }
  const angle = 2 * Math.atan2(sine, error.w * sign);
  const spin = (sign * Math.min(MAX_ANGULAR_SPEED, angle * LEVEL_RATE)) / sine;
  return new Vec3(error.x * spin, error.y * spin, error.z * spin);
}
