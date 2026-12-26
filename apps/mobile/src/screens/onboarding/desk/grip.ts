import { Vec3 } from "cannon-es";
import type { Body } from "cannon-es";
import type { Point2 } from "./body-shapes.ts";
import type { DeskWorld } from "./desk-world.ts";
import type { Hand } from "./hand.ts";
import { carriesLoad, supportHeight } from "./support-height.ts";

/**
 * 物を持ち上げ、運び、離す手順と、描く 1 フレームぶん物理を進める手順。
 * 画面（desk-scene.ts）と、オラクルの道具（desk-physics-sim.ts）が、同じものを使う。
 */

/** 持ち上げたときの、下にある面（机か、ほかの物の上面）からの高さ。影が広がって、浮いたことが分かる。 */
const LIFT_HEIGHT = 0.14;
/** 上に物が載った物を持つときの浮かせる高さ（下の物に引っかからない程度）。 */
const LOADED_LIFT = 0.015;
/**
 * 運ぶ先に加えて、行く手も調べる。人が、行く手の物にぶつかる前に手を上げるのと同じ。
 * ぶつかってから上げると、上がりきるまで横に進めず、引っ掛かる。
 * 今の動きを続けたときに LOOK_AHEAD（s）で進む長さに、CLEARANCE（場面の単位。約 1.5 cm）を足した所まで見る。
 * 進む長さだけだと、ゆっくり動かしたときに行く手をほとんど見ず、触れるまで上がらない。
 */
const LOOK_AHEAD = 0.15;
const CLEARANCE = 0.1;
/** 手を遅くしたり止めたりしても見続ける、行く手の長さの上限（場面の単位。約 4.5 cm）。 */
const KEEP_AHEAD = 0.3;
/** 離して投げる速さの上限（単位/s）。 */
const THROW_LIMIT = 8;
/**
 * 物理の 1 歩の時間の上限（s）。描くフレームを、これより短い等しい歩に分ける。60 fps なら 1 フレームに 1 歩で足りる
 * （1/60 s ちょうどにすると、フレームの間隔が少し揺れただけで 2 歩になる）。
 * 短くするほど、画面の遅い端末（低電力モードなど）で 1 フレームの計算が増え、さらに遅くなる。
 */
const MAX_STEP = 1 / 50;
/** 物が速く動くときは、1 歩で動く長さがこれを超えないように、1 歩を短くする（場面の単位）。触れる面の向きは、1 歩のあいだ変わらないとみなすため。 */
const MAX_TRAVEL = 0.05;
/** 短くした 1 歩の時間の下限（s）。フレームの間隔の揺れで歩数が増えないよう、1/120 s より少し長くする。 */
const MIN_STEP = 1 / 110;
/** 1 フレームで進める時間の上限（s）。これより長い遅れは捨てる（進め続けると、さらに重くなる）。 */
const MAX_FRAME = 1 / 30;

export class Grip {
  private readonly world: DeskWorld;
  private readonly body: Body;
  private readonly halfHeight: number;
  private readonly hand: Hand;
  /** 前に見た、行く手のいちばん先の場所。 */
  private readonly seen: Point2;
  /** 持ったとき、上にほかの物が載っていたか。 */
  readonly loaded: boolean;

  /** body（底までの高さ halfHeight）を持つ。上に物が載っていれば、ほとんど浮かせずに滑らせる。 */
  constructor(world: DeskWorld, body: Body, halfHeight: number) {
    this.world = world;
    this.body = body;
    this.halfHeight = halfHeight;
    this.loaded = carriesLoad(world, body);
    this.hand = world.hold(body);
    this.seen = { x: body.position.x, y: body.position.y };
    body.velocity.setZero();
    body.angularVelocity.setZero();
    body.wakeUp();
  }

  /** 物の中心を運ぶ先（机の面の上の位置）。 */
  moveTo(x: number, y: number): void {
    this.hand.target.x = x;
    this.hand.target.y = y;
  }

  /**
   * 目標の高さを、下にある物の上面より少し上に決める。
   * 運ぶ先と、その先の行く手にある物の高さも見て、ぶつかる前に浮かせる。
   */
  aim(): void {
    const { hand, body } = this;
    const { target } = hand;
    const { x, y } = body.position;
    const goal = { x: target.x - x, y: target.y - y };
    const beyond = this.lookAhead();
    const lift = this.loaded ? LOADED_LIFT : LIFT_HEIGHT;
    target.z =
      supportHeight(this.world, body, [
        { x: 0, y: 0 },
        goal,
        { x: beyond.x - x, y: beyond.y - y },
      ]) +
      this.halfHeight +
      lift;
  }

  /**
   * 行く手を見る、いちばん先の場所（机の面の上の位置）。
   * 手を遅くしても、前に見た場所が KEEP_AHEAD までの近さなら、そこを見続ける。見る場所を手前へ戻すと、
   * 物のすぐ手前で止めたときに、浮いた物がすぐ下がってしまう。向きを変えたら、新しい向きで見直す。
   */
  private lookAhead(): Point2 {
    const { hand, seen } = this;
    const { target, heading } = hand;
    const kept = (seen.x - target.x) * heading.x + (seen.y - target.y) * heading.y;
    const far = Math.max(hand.glide(LOOK_AHEAD) + CLEARANCE, Math.min(kept, KEEP_AHEAD));
    seen.x = target.x + heading.x * far;
    seen.y = target.y + heading.y * far;
    return seen;
  }

  /** 離す。moving なら、手で動かしていた速さのまま進み（慣性）、そうでなければ、その場に落ちる。 */
  release(moving: boolean): void {
    const { x, y } = this.hand.carried;
    const speed = Math.hypot(x, y);
    const scale = moving ? Math.min(1, THROW_LIMIT / Math.max(speed, 1e-9)) : 0;
    this.world.hand = null;
    this.body.velocity.set(x * scale, y * scale, Math.min(0, this.body.velocity.z));
    this.body.angularVelocity.copy(Vec3.ZERO);
    this.body.wakeUp();
  }
}

/** 物理を、描く 1 フレームの時間 dt だけ進める。持っている物は、フレームの終わりに指の位置へ着く。 */
export function stepFrame(world: DeskWorld, dt: number): void {
  const time = Math.min(dt, MAX_FRAME);
  if (time <= 0) {
    return;
  }
  if (world.hand) {
    world.hand.arriveIn = time;
  }
  const longest = Math.min(
    MAX_STEP,
    Math.max(MIN_STEP, MAX_TRAVEL / Math.max(world.topSpeed(time), 1e-9)),
  );
  const steps = Math.ceil(time / longest - 1e-6);
  for (let index = 0; index < steps; index += 1) {
    if (world.hand) {
      world.hand.arriveIn = ((steps - index) * time) / steps;
    }
    world.step(time / steps);
  }
}
