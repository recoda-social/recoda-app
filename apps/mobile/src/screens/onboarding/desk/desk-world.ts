import { Body, Plane, Vec3, World } from "cannon-es";
import { isAwake } from "./body-shapes.ts";
import { collide, isFar } from "./collide.ts";
import type { Approach, Contact } from "./collide.ts";
import { ContactConstraint, Mover, solveContacts } from "./contact-solver.ts";
import type { Push } from "./contact-solver.ts";
import { GRAVITY, MAX_ANGULAR_SPEED, MAX_LINEAR_SPEED } from "./desk-units.ts";
import { Hand } from "./hand.ts";
import { RigidBody } from "./rigid-body.ts";
import type { Surface } from "./rigid-body.ts";

/**
 * 机の上の物の物理の世界。長さの単位は場面と同じ（1 = 15 cm）、重さは kg。
 * 体と形・外接箱・光線は cannon-es のものを使い、1 歩の進め方（internalStep）だけを置き換える。
 * 1 歩は、もうすぐ触れる所を求め（collide.ts）、押し合いと摩擦を解き（contact-solver.ts）、止まったまとまりを眠らせる。
 */

/** 離れていても接点を作るすき間（場面の単位。約 0.75 mm）。これに、1 歩で近づく長さを足す。 */
const CONTACT_REACH = 0.005;
/** どの向きにも見込む、1 歩で動く長さに対する割合。ぶつかった物は、その 1 歩の中で弾かれて向きを変え、回り始める。 */
const SCATTER = 0.5;
/** 机と壁の表面（紙を貼った机）。 */
const DESK_SURFACE: Surface = { friction: 0.5, restitution: 0, rollingResistance: 0 };
/** 接点の法線の z がこれより大きければ、上下に重なっているとみなす。 */
const STACKED_SLOPE = 0.5;
/** 触れ合うまとまりの全部が、この時間（s）、この長さ（場面の単位。3 mm）より動かなければ、眠らせる。 */
const REST_TIME = 0.5;
const REST_DISTANCE = 0.02;

export class DeskWorld extends World {
  /** 物を持っている指。 */
  hand: Hand | null = null;
  /** 前の 1 歩の接点（形の組の番号ごと）。力積を次の 1 歩へ引き継ぐ。 */
  touches: ReadonlyMap<number, ContactConstraint> = new Map();

  constructor() {
    super({ gravity: new Vec3(0, 0, -GRAVITY), allowSleep: true });
    // 机の面（法線は +z）
    this.addBody(new Body({ mass: 0, shape: new Plane() }));
  }

  /** body を指で持つ。 */
  hold(body: Body): Hand {
    this.hand = new Hand(body);
    return this.hand;
  }

  override internalStep(dt: number): void {
    // 力積は力 × 時間なので、前の 1 歩と時間が違えば、その割合で引き継ぐ
    const timeRatio = this.dt > 0 ? dt / this.dt : 1;
    this.dt = dt;
    const found = this.findContacts(dt);
    const burdens = burdensOf(this.bodies, [...this.touches.values()].filter(isTouching));
    const movers = new Map(
      this.bodies.map((body) => [body, new Mover(body, isAwake(body), burdens.get(body))]),
    );
    const contacts = new Map<number, ContactConstraint>();
    for (const { a, b, key, contact } of found) {
      const moverA = movers.get(a);
      const moverB = movers.get(b);
      if (moverA && moverB) {
        const previous = this.touches.get(key);
        contacts.set(
          key,
          new ContactConstraint(moverA, moverB, contact, pairSurface(a, b), previous, timeRatio),
        );
      }
    }
    const pushes = this.pushes(movers, [...contacts.values()]);
    solveContacts([...movers.values()], [...contacts.values()], pushes, dt);
    // 眠っている物どうしの力は、起きたときにすぐ釣り合うよう、覚えておく
    for (const [key, contact] of this.touches) {
      if (!moves(contact.a.body) && !moves(contact.b.body)) {
        contacts.set(key, contact);
      }
    }
    this.touches = contacts;
    this.hand?.follow(dt);
    this.rest(dt);
    this.time += dt;
    this.stepnumber += 1;
  }

  /**
   * 動いている体の、もうすぐ触れる所を求める。動いている物が近づいた、眠っている物は起こす。
   * 物どうしを先に、動かない物（机・壁）を後に並べる。後に解くほど強く守られるので、強く押された物も机へ沈まない。
   */
  private findContacts(dt: number): Array<FoundContact> {
    const items = this.bodies.filter(({ mass }) => mass > 0);
    const motions = new Map(items.map((body) => [body, this.motionOf(body, dt)]));
    const found: Array<FoundContact> = [];
    let woke = false;
    const visit = (a: Body, b: Body) => {
      const approach = approachOf(motions.get(a) ?? STILL, motions.get(b) ?? STILL);
      if (!mayTouch(a, b) || isFar(boxOf(a), boxOf(b), approach)) {
        return;
      }
      collide(a, b, approach, (contact, key) => {
        found.push({ a, b, key, contact });
        const strike = Math.hypot(approach.x, approach.y, approach.z);
        for (const body of [a, b]) {
          // ぶつけられた物は、この 1 歩のうちに、ぶつけた物の速さで飛び出しうる
          const motion = motions.get(body);
          if (motion) {
            motions.set(body, { ...motion, scatter: Math.max(motion.scatter, strike) });
          }
          if (body.sleepState === Body.SLEEPING && body.type === Body.DYNAMIC) {
            body.wakeUp();
            woke = true;
          }
        }
      });
    };
    for (const body of items) {
      body.updateAABB();
    }
    items.forEach((a, index) => {
      for (const b of items.slice(index + 1)) {
        visit(a, b);
      }
    });
    for (const fixed of this.bodies.filter(({ mass }) => mass === 0)) {
      if (fixed.aabbNeedsUpdate) {
        fixed.updateAABB();
      }
      for (const item of items) {
        visit(item, fixed);
      }
    }
    // 起こした物の接点も要るので、調べ直す
    return woke ? this.findContacts(dt) : found;
  }

  /** 次の dt 秒で、いちばん速く動く体の速さ。 */
  topSpeed(dt: number): number {
    return Math.max(...this.bodies.map((body) => this.motionOf(body, dt).along.length())) / dt;
  }

  /** 次の 1 歩での、体の動き。 */
  private motionOf(body: Body, dt: number): Motion {
    if (!moves(body)) {
      return STILL;
    }
    const drift = body.velocity.scale(dt);
    drift.z -= GRAVITY * dt * dt;
    // 指が引く物は、今の速さではなく、指の決めた速さで動く
    const along = this.hand?.body === body ? this.hand.stride(dt) : drift;
    const turn = body.angularVelocity.length() * body.boundingRadius * dt;
    return { along, scatter: SCATTER * Math.max(along.length(), drift.length()) + turn };
  }

  /** 重力・空気の抵抗と、指の力。 */
  private pushes(
    movers: ReadonlyMap<Body, Mover>,
    contacts: ReadonlyArray<ContactConstraint>,
  ): Array<Push> {
    const pushes: Array<Push> = [];
    for (const [body, mover] of movers) {
      if (!mover.moves) {
        continue;
      }
      if (this.hand?.body === body) {
        const before = blockersOf(body, [...this.touches.values()]).some(isTouching);
        const blockers = blockersOf(body, contacts);
        pushes.push(this.hand.pull(mover, () => before || blockers.some(isTouching)));
      } else {
        pushes.push((h) => {
          mover.vz -= GRAVITY * h;
          if (body instanceof RigidBody) {
            body.dragThroughAir(mover, h);
          }
        });
      }
    }
    return pushes;
  }

  /** 触れ合う（近い）まとまりの全部が止まって見えるまま REST_TIME たったら、まとめて眠らせる。 */
  private rest(dt: number): void {
    const groups = new Map<Body, Set<RigidBody>>();
    for (const body of this.bodies) {
      if (body instanceof RigidBody && isAwake(body)) {
        limitLength(body.velocity, MAX_LINEAR_SPEED);
        limitLength(body.angularVelocity, MAX_ANGULAR_SPEED);
        // 指で持っている物は、止まっていても、すぐまた動く
        if (this.hand?.body === body) {
          body.restTime = 0;
        } else {
          body.countRest(REST_DISTANCE, dt);
        }
        groups.set(body, new Set([body]));
      }
    }
    for (const contact of this.touches.values()) {
      const a = groups.get(contact.a.body);
      const b = groups.get(contact.b.body);
      if (a && b && a !== b) {
        for (const body of b) {
          a.add(body);
          groups.set(body, a);
        }
      }
    }
    for (const group of new Set(groups.values())) {
      if ([...group].every(({ restTime }) => restTime > REST_TIME)) {
        for (const body of group) {
          body.restTime = 0;
          body.sleep();
        }
      }
    }
  }
}

/** body の行く手をふさぐ接点。上に載っているだけの物は、行く手をふさがない。 */
function blockersOf(body: Body, contacts: ReadonlyArray<ContactConstraint>) {
  return contacts.filter(
    ({ a, b, normal }) =>
      (a.body === body && normal.z < STACKED_SLOPE) ||
      (b.body === body && -normal.z < STACKED_SLOPE),
  );
}

function isTouching(contact: ContactConstraint): boolean {
  return contact.touching();
}

type FoundContact = { a: Body; b: Body; key: number; contact: Contact };

/** 体ごとの、上に積まれた物の重さの合計。前の 1 歩で押し合った接点から、上にある体から順に、下の体へ重さを足していく。 */
function burdensOf(
  bodies: ReadonlyArray<Body>,
  touching: ReadonlyArray<ContactConstraint>,
): ReadonlyMap<Body, number> {
  const below = new Map<Body, Set<Body>>();
  for (const { a, b, normal } of touching) {
    if (a.body.mass > 0 && b.body.mass > 0 && Math.abs(normal.z) > STACKED_SLOPE) {
      const [lower, upper] = normal.z > 0 ? [a.body, b.body] : [b.body, a.body];
      below.set(upper, (below.get(upper) ?? new Set()).add(lower));
    }
  }
  const burdens = new Map<Body, number>();
  const fromTop = bodies.filter((body) => body.mass > 0);
  fromTop.sort((a, b) => b.position.z - a.position.z);
  for (const upper of fromTop) {
    const load = upper.mass + (burdens.get(upper) ?? 0);
    for (const lower of below.get(upper) ?? []) {
      burdens.set(lower, (burdens.get(lower) ?? 0) + load);
    }
  }
  return burdens;
}

function moves(body: Body): boolean {
  return body.type !== Body.STATIC && body.sleepState !== Body.SLEEPING;
}

/** 押し合う組か。どちらかが動ける体で、どちらかが起きていて、当たりの組（壁は 1 つの物だけに当たる）が合うもの。 */
function mayTouch(a: Body, b: Body): boolean {
  return (
    (a.type === Body.DYNAMIC || b.type === Body.DYNAMIC) &&
    (moves(a) || moves(b)) &&
    (a.collisionFilterGroup & b.collisionFilterMask) !== 0 &&
    (b.collisionFilterGroup & a.collisionFilterMask) !== 0
  );
}

/** 1 歩での体の動き。along は中心の動きの見込み、scatter は、どの向きにも見込む長さ。 */
type Motion = { along: Vec3; scatter: number };
const STILL: Motion = { along: new Vec3(), scatter: 0 };

function approachOf(a: Motion, b: Motion): Approach {
  return {
    x: a.along.x - b.along.x,
    y: a.along.y - b.along.y,
    z: a.along.z - b.along.z,
    slack: CONTACT_REACH + a.scatter + b.scatter,
  };
}

function boxOf({ aabb: { lowerBound, upperBound } }: Body) {
  return { low: lowerBound, high: upperBound };
}

function surfaceOf(body: Body): Surface {
  return body instanceof RigidBody ? body.surface : DESK_SURFACE;
}

function pairSurface(a: Body, b: Body): Surface {
  const p = surfaceOf(a);
  const q = surfaceOf(b);
  return {
    friction: Math.sqrt(p.friction * q.friction),
    restitution: Math.max(p.restitution, q.restitution),
    rollingResistance: Math.max(p.rollingResistance, q.rollingResistance),
  };
}

function limitLength(vector: Vec3, max: number): void {
  const length = vector.length();
  if (length > max) {
    vector.scale(max / length, vector);
  }
}
