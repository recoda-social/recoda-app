import type { Body, Mat3, Quaternion, Vec3 } from "cannon-es";
import type { Contact } from "./collide.ts";

/**
 * 接点と、指の力を解く。1 歩を SUBSTEPS に細かく分け、分けた 1 歩ごとに「速さに力を足す → 接点を解く → 位置を進める」を行う
 * （Box2D v3 の Soft Step と同じ方式）。細かく分けると、重さの大きく違う物の積み重ねも、少ない計算で支えられる。
 *
 * - 押し合い: まだ離れている接点では、すき間が埋まる速さまで許す。重なった接点は、少しずつ押し戻す。
 *   押し戻しで付いた速さは、そのあと取り除く（relax）ので、押し戻された物がはね飛ばない。
 * - 摩擦: 押し合う力に摩擦係数を掛けた強さまで、滑り・ひねり・転がりを止める（クーロン摩擦）。
 * - はね返り: ぶつかった速さが大きいときだけ、最後に 1 度足す。
 */

/** 1 歩を分ける数。 */
const SUBSTEPS = 4;
/** 分けた 1 歩ごとに、接点の全部を回って解く回数。 */
const SWEEPS = 2;
/** 重なりのうち、分けた 1 歩で押し戻す割合。 */
const PUSH_SHARE = 0.2;
/** 重なりを押し戻す速さの上限（場面の単位/s。0.45 m/s）。 */
const MAX_PUSH_SPEED = 3;
/** これより遅くぶつかったら、はね返らない（場面の単位/s。0.3 m/s）。 */
const BOUNCE_SPEED = 2;

/** 下敷きになった物に載せて解ける重さの、その物の重さに対する倍率。 */
const MAX_BURDEN = 1;

/** 2 つの体の触れ方の、解くあいだの値。摩擦は接点の真ん中 1 か所で、まとめて解く。 */
type Surfaces = { friction: number; restitution: number; rollingResistance: number };

/** 解くあいだの体の値。動かない体（机・壁・決まった道筋で動かす体）は、重さを無限大とみなす。 */
export class Mover {
  readonly body: Body;
  readonly inverseMass: number;
  /** 慣性の逆行列（世界の座標。行ごと）。 */
  readonly inertia: ReadonlyArray<number>;
  vx: number;
  vy: number;
  vz: number;
  wx: number;
  wy: number;
  wz: number;
  /** この 1 歩で動いた長さと、回った角度。 */
  dx = 0;
  dy = 0;
  dz = 0;
  ax = 0;
  ay = 0;
  az = 0;

  /** burden は、この体の上に積まれた物の重さの合計（kg）。 */
  constructor(body: Body, moves: boolean, burden = 0) {
    this.body = body;
    if (moves) {
      body.updateInertiaWorld();
    }
    // 重い物の下敷きになった軽い物は、押し合いの計算の中だけ、載った重さの MAX_BURDEN 分の 1 までは重いとみなす。
    // 重さが何十倍も違うと、力が下まで伝わりきらずに沈む。下敷きの物は、載った重さとの摩擦で動きが決まるので、
    // 自分の重さはほとんど効かない
    const lightness = Math.min(1, (body.mass * MAX_BURDEN) / Math.max(burden, 1e-9));
    this.inverseMass = moves ? body.invMass * lightness : 0;
    this.inertia = moves
      ? body.invInertiaWorld.elements.map((value) => value * lightness)
      : NO_INERTIA;
    this.vx = body.velocity.x;
    this.vy = body.velocity.y;
    this.vz = body.velocity.z;
    this.wx = body.angularVelocity.x;
    this.wy = body.angularVelocity.y;
    this.wz = body.angularVelocity.z;
  }

  get moves(): boolean {
    return this.inverseMass > 0;
  }
}

const NO_INERTIA: Mat3["elements"] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/**
 * 1 つの向きの拘束（ヤコビアンの 1 行）。a と b の、点での速さの差を 1 つの向きに測り、その向きに力積を掛ける。
 * linear が 0 なら、回転だけの拘束（ひねり・転がり）。
 */
class Row {
  readonly a: Mover;
  readonly b: Mover;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** a と b の、回転の向き（腕 × 向き）と、それに慣性の逆行列を掛けたもの。 */
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly bx: number;
  readonly by: number;
  readonly bz: number;
  readonly iax: number;
  readonly iay: number;
  readonly iaz: number;
  readonly ibx: number;
  readonly iby: number;
  readonly ibz: number;
  /** 力積 1 で変わる速さの逆数（有効質量）。 */
  readonly mass: number;
  impulse = 0;

  constructor(
    a: Mover,
    b: Mover,
    linear: { x: number; y: number; z: number },
    armA: { x: number; y: number; z: number },
    armB: { x: number; y: number; z: number },
  ) {
    this.a = a;
    this.b = b;
    this.x = linear.x;
    this.y = linear.y;
    this.z = linear.z;
    this.ax = armA.x;
    this.ay = armA.y;
    this.az = armA.z;
    this.bx = armB.x;
    this.by = armB.y;
    this.bz = armB.z;
    const [a0 = 0, a1 = 0, a2 = 0, a3 = 0, a4 = 0, a5 = 0, a6 = 0, a7 = 0, a8 = 0] = a.inertia;
    this.iax = a0 * armA.x + a1 * armA.y + a2 * armA.z;
    this.iay = a3 * armA.x + a4 * armA.y + a5 * armA.z;
    this.iaz = a6 * armA.x + a7 * armA.y + a8 * armA.z;
    const [b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, b7 = 0, b8 = 0] = b.inertia;
    this.ibx = b0 * armB.x + b1 * armB.y + b2 * armB.z;
    this.iby = b3 * armB.x + b4 * armB.y + b5 * armB.z;
    this.ibz = b6 * armB.x + b7 * armB.y + b8 * armB.z;
    const squared = linear.x * linear.x + linear.y * linear.y + linear.z * linear.z;
    const inverse =
      (a.inverseMass + b.inverseMass) * squared +
      (this.iax * armA.x + this.iay * armA.y + this.iaz * armA.z) +
      (this.ibx * armB.x + this.iby * armB.y + this.ibz * armB.z);
    this.mass = inverse > 0 ? 1 / inverse : 0;
  }

  /** この向きの、b の a に対する速さ。 */
  speed(): number {
    const { a, b } = this;
    return (
      (b.vx - a.vx) * this.x +
      (b.vy - a.vy) * this.y +
      (b.vz - a.vz) * this.z +
      (b.wx * this.bx + b.wy * this.by + b.wz * this.bz) -
      (a.wx * this.ax + a.wy * this.ay + a.wz * this.az)
    );
  }

  /** この 1 歩で、b が a に対してこの向きに動いた長さ。 */
  travel(): number {
    const { a, b } = this;
    return (
      (b.dx - a.dx) * this.x +
      (b.dy - a.dy) * this.y +
      (b.dz - a.dz) * this.z +
      (b.ax * this.bx + b.ay * this.by + b.az * this.bz) -
      (a.ax * this.ax + a.ay * this.ay + a.az * this.az)
    );
  }

  apply(impulse: number): void {
    const { a, b } = this;
    if (a.inverseMass > 0) {
      const share = a.inverseMass * impulse;
      a.vx -= share * this.x;
      a.vy -= share * this.y;
      a.vz -= share * this.z;
      a.wx -= impulse * this.iax;
      a.wy -= impulse * this.iay;
      a.wz -= impulse * this.iaz;
    }
    if (b.inverseMass > 0) {
      const share = b.inverseMass * impulse;
      b.vx += share * this.x;
      b.vy += share * this.y;
      b.vz += share * this.z;
      b.wx += impulse * this.ibx;
      b.wy += impulse * this.iby;
      b.wz += impulse * this.ibz;
    }
  }

  /** この向きの速さを 0 に近づける。力積の大きさは limit まで。 */
  resist(limit: number): void {
    const before = this.impulse;
    this.impulse = Math.max(-limit, Math.min(limit, before - this.mass * this.speed()));
    this.apply(this.impulse - before);
  }
}

type Point = { row: Row; id: number; gap: number; lever: number; approach: number; peak: number };

/** 1 組の形の接点を解く。前の 1 歩の力積を引き継いで始めるので、積み重ねた物がすぐに釣り合う。 */
export class ContactConstraint {
  readonly a: Mover;
  readonly b: Mover;
  readonly normal: Vec3;
  readonly points: ReadonlyArray<Point>;
  private readonly surfaces: Surfaces;
  private readonly slide: readonly [Row, Row];
  private readonly twist: Row;
  private readonly roll: readonly [Row, Row];
  /** 滑り・ひねり・転がりの、すべての行。 */
  private readonly grips: ReadonlyArray<Row>;
  /** 力がかかっているか。かかっていなければ、どの行の力積も 0。 */
  private loaded: boolean;

  constructor(
    a: Mover,
    b: Mover,
    { normal, points }: Contact,
    surfaces: Surfaces,
    previous: ContactConstraint | undefined,
    timeRatio: number,
  ) {
    // 上の物が離れて軽くなった体には、載っていたときの大きな力積を、軽くなった割合だけ減らして引き継ぐ（そのままだと跳ね上がる）
    const carryOver = previous
      ? timeRatio * Math.min(massRatio(previous.a, a), massRatio(previous.b, b), 1)
      : 0;
    this.a = a;
    this.b = b;
    this.normal = normal;
    this.surfaces = surfaces;
    const middle = { x: 0, y: 0, z: 0 };
    for (const { x, y, z } of points) {
      middle.x += x / points.length;
      middle.y += y / points.length;
      middle.z += z / points.length;
    }
    this.points = points.map((point) => {
      const row = pointRow(a, b, normal, point);
      const lever = Math.hypot(point.x - middle.x, point.y - middle.y, point.z - middle.z);
      return { row, id: point.id, gap: point.gap, lever, approach: row.speed(), peak: 0 };
    });
    if (previous) {
      inheritLoad(this.points, previous.points, carryOver);
    }
    // 法線に垂直な、互いに垂直な 2 つの向き
    const across =
      Math.abs(normal.z) > 0.7
        ? { x: normal.z, y: 0, z: -normal.x }
        : { x: -normal.y, y: normal.x, z: 0 };
    const length = Math.hypot(across.x, across.y, across.z);
    const u = { x: across.x / length, y: across.y / length, z: across.z / length };
    const v = crossOf(normal, u);
    const none = { x: 0, y: 0, z: 0 };
    this.slide = [pointRow(a, b, u, middle), pointRow(a, b, v, middle)];
    this.twist = new Row(a, b, none, normal, normal);
    this.roll = [new Row(a, b, none, u, u), new Row(a, b, none, v, v)];
    if (previous) {
      this.slide[0].impulse = previous.slide[0].impulse * carryOver;
      this.slide[1].impulse = previous.slide[1].impulse * carryOver;
      this.twist.impulse = previous.twist.impulse * carryOver;
      this.roll[0].impulse = previous.roll[0].impulse * carryOver;
      this.roll[1].impulse = previous.roll[1].impulse * carryOver;
    }
    this.grips = [...this.slide, this.twist, ...this.roll];
    this.loaded = previous !== undefined;
  }

  /** 触れているか（押し合ったか、重なっている）。 */
  touching(): boolean {
    return this.points.some(({ row, gap, peak }) => peak > 0 || gap + row.travel() <= 0);
  }

  /** 前の計算の力積を、はじめに掛ける。 */
  warmStart(): void {
    if (!this.loaded) {
      return;
    }
    for (const { row } of this.points) {
      row.apply(row.impulse);
    }
    for (const row of this.grips) {
      row.apply(row.impulse);
    }
  }

  /** push なら重なりを押し戻す。そうでなければ、押し戻しで付いた速さを取り除く。 */
  solve(h: number, push: boolean): void {
    let load = 0;
    let torque = 0;
    for (const point of this.points) {
      const { row } = point;
      const gap = point.gap + row.travel();
      let bias = 0;
      if (gap > 0) {
        bias = gap / h;
      } else if (push) {
        bias = Math.max((PUSH_SHARE * gap) / h, -MAX_PUSH_SPEED);
      }
      const before = row.impulse;
      row.impulse = Math.max(0, before - row.mass * (row.speed() + bias));
      point.peak = Math.max(point.peak, row.impulse);
      row.apply(row.impulse - before);
      load += row.impulse;
      torque += row.impulse * point.lever;
    }
    // 押し合っていない接点には、摩擦も働かない（もうすぐ触れるだけの接点の計算を省く）
    if (load === 0 && !this.loaded) {
      return;
    }
    this.loaded = load > 0;
    // 摩擦の上限は、今解いた押し合う力から決める
    const { friction, rollingResistance } = this.surfaces;
    this.slideWithin(friction * load);
    this.twist.resist(friction * torque);
    for (const row of this.roll) {
      row.resist(load * rollingResistance);
    }
  }

  /** 滑りを止める。2 つの向きの力積を合わせた長さを、limit までにする（どの向きにも同じ強さの摩擦）。 */
  private slideWithin(limit: number): void {
    const [u, v] = this.slide;
    const beforeU = u.impulse;
    const beforeV = v.impulse;
    const wantU = beforeU - u.mass * u.speed();
    const wantV = beforeV - v.mass * v.speed();
    const length = Math.hypot(wantU, wantV);
    const scale = length > limit ? limit / length : 1;
    u.impulse = wantU * scale;
    v.impulse = wantV * scale;
    u.apply(u.impulse - beforeU);
    v.apply(v.impulse - beforeV);
  }

  bounce(): void {
    const { restitution } = this.surfaces;
    for (const { row, approach, peak } of this.points) {
      if (approach > -BOUNCE_SPEED || peak === 0 || restitution === 0) {
        continue;
      }
      const before = row.impulse;
      row.impulse = Math.max(0, before - row.mass * (row.speed() + restitution * approach));
      row.apply(row.impulse - before);
    }
  }
}

/**
 * 前の 1 歩で支えていた力積を引き継ぐ。同じ番号の接点へ渡し、無くなった接点の分は、残った接点で等しく分ける
 * （支える点の選び方が変わるたびに力を失うと、軽い物に載せた重い物が沈んで揺れる）。
 */
function inheritLoad(
  points: ReadonlyArray<Point>,
  previous: ReadonlyArray<Point>,
  carryOver: number,
): void {
  let lost = 0;
  for (const { id, row } of previous) {
    const same = points.find((point) => point.id === id);
    if (same) {
      same.row.impulse = row.impulse * carryOver;
    } else {
      lost += row.impulse * carryOver;
    }
  }
  for (const { row } of points) {
    row.impulse += lost / points.length;
  }
}

/** 前の 1 歩から今への、計算の中での重さの比（動かない体は 1）。 */
function massRatio(before: Mover, now: Mover): number {
  return before.moves && now.moves ? before.inverseMass / now.inverseMass : 1;
}

function crossOf(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** 点 at で、向き direction に働く拘束。 */
function pointRow(
  a: Mover,
  b: Mover,
  direction: { x: number; y: number; z: number },
  at: { x: number; y: number; z: number },
): Row {
  const armOf = ({ body: { position } }: Mover) =>
    crossOf({ x: at.x - position.x, y: at.y - position.y, z: at.z - position.z }, direction);
  return new Row(a, b, direction, armOf(a), armOf(b));
}

/** 接点のほかに、体へ力を加えるもの（重力・指）。分けた 1 歩ごとに呼ばれる。 */
export type Push = (h: number) => void;

/** movers を dt 秒すすめる。 */
export function solveContacts(
  movers: ReadonlyArray<Mover>,
  contacts: ReadonlyArray<ContactConstraint>,
  pushes: ReadonlyArray<Push>,
  dt: number,
): void {
  const h = dt / SUBSTEPS;
  for (let step = 0; step < SUBSTEPS; step += 1) {
    for (const push of pushes) {
      push(h);
    }
    for (const contact of contacts) {
      contact.warmStart();
    }
    sweep(contacts, h, true);
    for (const mover of movers) {
      advance(mover, h);
    }
    sweep(contacts, h, false);
  }
  for (const contact of contacts) {
    contact.bounce();
  }
  for (const { body, moves, vx, vy, vz, wx, wy, wz } of movers) {
    if (moves) {
      body.velocity.set(vx, vy, vz);
      body.angularVelocity.set(wx, wy, wz);
      body.aabbNeedsUpdate = true;
    }
  }
}

function sweep(contacts: ReadonlyArray<ContactConstraint>, h: number, push: boolean): void {
  for (let round = 0; round < SWEEPS; round += 1) {
    for (const contact of contacts) {
      contact.solve(h, push);
    }
  }
}

/** 今の速さで、位置と向きを h 秒すすめる。 */
function advance(mover: Mover, h: number): void {
  if (!mover.moves) {
    return;
  }
  const { body, vx, vy, vz, wx, wy, wz } = mover;
  mover.dx += vx * h;
  mover.dy += vy * h;
  mover.dz += vz * h;
  mover.ax += wx * h;
  mover.ay += wy * h;
  mover.az += wz * h;
  const { position, quaternion } = body;
  position.set(position.x + vx * h, position.y + vy * h, position.z + vz * h);
  turn(quaternion, wx * h, wy * h, wz * h);
}

/** 向き q を、回転ベクトル (x, y, z) だけ回す。 */
function turn(q: Quaternion, x: number, y: number, z: number): void {
  q.set(
    q.x + (x * q.w + y * q.z - z * q.y) / 2,
    q.y + (y * q.w + z * q.x - x * q.z) / 2,
    q.z + (z * q.w + x * q.y - y * q.x) / 2,
    q.w - (x * q.x + y * q.y + z * q.z) / 2,
  );
  q.normalize();
}
