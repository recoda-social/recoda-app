import { Vec3 } from "cannon-es";
import type { Body } from "cannon-es";
import { describe, expect, it } from "vite-plus/test";
import { buildDesk, endHold, holdFrame, settleDesk, startHold } from "./desk-physics-sim.ts";
import type { DeskSimItem } from "./desk-physics-sim.ts";
import { DESK_ITEMS } from "./layout.ts";
import type { DeskModelKind } from "./materials.ts";
import { GRAVITY } from "./desk-units.ts";
import type { DeskWorld } from "./desk-world.ts";
import { placedHulls } from "./placed-hull.ts";

/** 机の物が、現実の法則（落ちる時間・摩擦で止まるまでの長さ・釣り合い）どおりに動くか。 */

const STEP = 1 / 120;
/** 机の摩擦の強さ（desk-world.ts の DESK_SURFACE）。 */
const DESK_FRICTION = 0.5;

/** kinds の物だけを机に置いた世界。壁も外す。 */
function deskWith(...kinds: ReadonlyArray<DeskModelKind>) {
  const { world, items } = buildDesk();
  const kept = kinds.flatMap((kind) => items.filter((item) => item.kind === kind));
  const [desk] = world.bodies;
  const others = world.bodies.filter(
    (body) => body !== desk && !kept.some((item) => item.body === body),
  );
  for (const body of others) {
    world.removeBody(body);
  }
  return { world, items: kept };
}

function run(world: DeskWorld, seconds: number, until: () => boolean = () => false): number {
  let time = 0;
  while (time < seconds && !until()) {
    world.step(STEP);
    time += STEP;
  }
  return time;
}

function lowest(body: Body): number {
  body.updateAABB();
  return body.aabb.lowerBound.z;
}

/** items を、下から順に積む。 */
function stack(items: ReadonlyArray<DeskSimItem>) {
  let top = 0;
  for (const { body } of items) {
    body.position.set(0, 0, 0);
    body.position.z = top + 0.02 - lowest(body);
    body.updateAABB();
    top = body.aabb.upperBound.z;
    body.wakeUp();
  }
}

/** 真上から見て item が over と重ならない、over の真ん中までの距離（原点に置いた over へ、angle の向きに近づく）。 */
function outsideDistance(item: Body, over: Body, angle: number): number {
  over.position.x = 0;
  over.position.y = 0;
  const reach = item.boundingRadius + over.boundingRadius;
  const areas = [item, over].map((body) =>
    placedHulls(body).flatMap((hull) =>
      (hull?.corners ?? []).map(
        ({ x, y }) =>
          (x - body.position.x) * Math.cos(angle) + (y - body.position.y) * Math.sin(angle),
      ),
    ),
  );
  const [own = [], others = []] = areas;
  return Math.min(reach, Math.max(...own) - Math.min(...others)) + 0.2;
}

describe("机の物の動き", () => {
  it.each<[DeskModelKind, number]>([
    ["cd", 0.25],
    ["memo", 0.4],
    ["cassette", 0.3],
  ])("%s は、速さの 2 乗 ÷ (2 × 摩擦係数 × 重力) だけ滑って止まる", (kind, friction) => {
    const { world, items } = deskWith(kind);
    const [item] = items;
    settleDesk(world, 3);
    const speed = 6;
    item?.body.velocity.set(speed, 0, 0);
    item?.body.wakeUp();
    const from = item?.body.position.x ?? 0;
    settleDesk(world, 3);
    const expected = speed ** 2 / (2 * Math.sqrt(friction * DESK_FRICTION) * GRAVITY);
    const slid = (item?.body.position.x ?? 0) - from;
    expect(Math.abs(slid / expected - 1)).toBeLessThan(0.05);
  });

  it("落ちる時間は √(2 × 高さ ÷ 重力) で、薄く軽いメモは空気の抵抗で遅れる", () => {
    const height = 2;
    const fall = (kind: DeskModelKind) => {
      const { world, items } = deskWith(kind);
      const [item] = items;
      settleDesk(world, 3);
      if (item) {
        item.body.position.z += height;
        item.body.wakeUp();
        return run(world, 3, () => lowest(item.body) < 0.005);
      }
      return 0;
    };
    const vacuum = Math.sqrt((2 * height) / GRAVITY);
    expect(Math.abs(fall("cassette") / vacuum - 1)).toBeLessThan(0.05);
    expect(fall("memo") / vacuum).toBeGreaterThan(1.1);
  });

  // 布張りのノートの上では、机の上より少し転がりにくい
  it.each<[string, ReadonlyArray<DeskModelKind>, ReadonlyArray<number>]>([
    ["机", ["headphone"], [1, -1, 5, -10, 30]],
    ["ノート", ["headphone", "notebook"], [5, -5, -10, 30]],
  ])(
    "イヤーカップで%sに立てたヘッドホンは、少し傾いていれば、倒れて平らに寝る",
    (_, kinds, tilts) => {
      for (const tilt of tilts) {
        const { world, items } = deskWith(...kinds);
        const [headphone, below] = items;
        expect(headphone).toBeTruthy();
        if (!headphone) {
          continue;
        }
        const { body } = headphone;
        // 左右のイヤーカップを結ぶ向き。はじめは寝ているので、このまわりに 90 度起こすと、イヤーカップで立つ
        const spin = DESK_ITEMS.find(({ kind }) => kind === "headphone")?.spin ?? 0;
        const across = new Vec3(Math.cos(spin), Math.sin(spin), 0);
        body.quaternion.setFromAxisAngle(across, ((90 + tilt) * Math.PI) / 180);
        below?.body.updateAABB();
        const { x = 0, y = 0 } = below?.body.position ?? {};
        body.position.set(x, y, 0);
        body.position.z = (below?.body.aabb.upperBound.z ?? 0) + 0.002 - lowest(body);
        body.wakeUp();
        expect(settleDesk(world, 6)).toBeLessThan(4);
        const lying = Math.abs(body.quaternion.vmult(new Vec3(0, 0, 1)).z);
        expect(lying, String(tilt)).toBeGreaterThan(0.9);
      }
    },
  );

  it.each<DeskModelKind>(["cassette", "cd", "pen", "memo"])(
    "ヘッドホンの下から %s を引き抜くと、ヘッドホンは立ったまま止まらない",
    (kind) => {
      for (let turn = 0; turn < 8; turn += 1) {
        const { world, items } = deskWith("headphone", kind);
        const [headphone, item] = items;
        if (!headphone || !item) {
          continue;
        }
        const angle = (turn * Math.PI) / 4;
        item.body.position.x = 0;
        item.body.position.y = 0;
        headphone.body.position.set(-0.1, -0.3, headphone.body.position.z + 0.35);
        settleDesk(world, 4);
        const { x, y } = item.body.position;
        const hold = startHold(world, item);
        for (let frame = 0; frame < 60; frame += 1) {
          const along = Math.min(1.2, (frame * 2) / 60);
          holdFrame(world, hold, x + Math.cos(angle) * along, y + Math.sin(angle) * along, 60);
        }
        endHold(world, hold, false);
        expect(settleDesk(world, 6)).toBeLessThan(4);
        // 引き抜いた物の上に載っていれば、傾いて止まってよい。机だけに触れているなら、平らに寝ている
        const leans = [...world.touches.values()].some(
          ({ a, b }) =>
            [a.body, b.body].includes(headphone.body) && [a.body, b.body].includes(item.body),
        );
        const lying = Math.abs(headphone.body.quaternion.vmult(new Vec3(0, 0, 1)).z);
        expect(lying, String(turn)).toBeGreaterThan(leans ? 0.7 : 0.95);
      }
    },
  );

  it.each<[ReadonlyArray<DeskModelKind>]>([
    [["memo", "notebook"]],
    [["cd", "notebook"]],
    [["memo", "headphone"]],
    [["memo", "cd", "cassette", "notebook"]],
  ])("%j の順に積むと、軽い物が下でも、沈まずに 1 秒以内に止まる", (kinds) => {
    const { world, items } = deskWith(...kinds);
    stack(items);
    expect(settleDesk(world, 3)).toBeLessThan(1);
    items.forEach(({ body }, index) => {
      const below = items[index - 1]?.body;
      below?.updateAABB();
      expect(lowest(body)).toBeGreaterThan((below?.aabb.upperBound.z ?? 0) - 0.002);
    });
  });

  it.each<[DeskModelKind, DeskModelKind]>([
    ["cassette", "headphone"],
    ["cd", "headphone"],
    ["cassette", "notebook"],
  ])("%s を %s の上へ運ぶと、ぶつかる前に上がり、指から遅れない", (carried, obstacle) => {
    for (const speed of [2, 4, 8]) {
      const { world, items } = deskWith(carried, obstacle);
      const [item, over] = items;
      if (!item || !over) {
        continue;
      }
      item.body.position.set(0, -1.65, item.body.position.z);
      over.body.position.set(0, 0.1, over.body.position.z);
      settleDesk(world, 3);
      const hold = startHold(world, item);
      for (let frame = 0; frame < 20; frame += 1) {
        holdFrame(world, hold, 0, -1.65, 60);
      }
      let lag = 0;
      for (let y = -1.65; y < 1.4; y += speed / 60) {
        holdFrame(world, hold, 0, y, 60);
        lag = Math.max(lag, Math.abs(y - item.body.position.y));
      }
      expect(lag, `${speed}`).toBeLessThan(0.02);
    }
  });

  it.each<[DeskModelKind, DeskModelKind]>([
    ["cd", "headphone"],
    ["memo", "headphone"],
    ["pen", "headphone"],
    ["cassette", "pen"],
    ["notebook", "pen"],
    ["notebook", "headphone"],
    ["cd", "cassette"],
  ])(
    "%s を %s へゆっくり被せても、どの向きからでも、つっかえず、押しのけずに乗り上げる",
    (carried, obstacle) => {
      for (const speed of [0.2, 0.6]) {
        for (let turn = 0; turn < 8; turn += 1) {
          const angle = (turn * Math.PI) / 4 + 0.2;
          const { world, items } = deskWith(carried, obstacle);
          const [item, over] = items;
          if (!item || !over) {
            continue;
          }
          for (const { bounds } of items) {
            Object.assign(bounds ?? {}, { minX: -99, maxX: 99, minY: -99, maxY: 99 });
          }
          const start = outsideDistance(item.body, over.body, angle);
          item.body.position.x = -Math.cos(angle) * start;
          item.body.position.y = -Math.sin(angle) * start;
          settleDesk(world, 3);
          const from = over.body.position.clone();
          const hold = startHold(world, item);
          let lag = 0;
          for (let along = -start; along < 0; along += speed / 60) {
            const [x, y] = [Math.cos(angle) * along, Math.sin(angle) * along];
            holdFrame(world, hold, x, y, 60);
            lag = Math.max(lag, Math.hypot(x - item.body.position.x, y - item.body.position.y));
          }
          expect(lag, `${speed}, ${turn}`).toBeLessThan(0.03);
          expect(over.body.position.distanceTo(from), `${speed}, ${turn}`).toBeLessThan(0.02);
        }
      }
    },
  );

  it.each([
    ["すぐ手前で止まるなら、CD は浮いたまま下がらない", 0.75, 0.5, 0.9],
    ["離れて止まるなら、CD は浮き上がらない", 0.5, 0, 0.2],
  ])("ヘッドホンの%s", (_, travel, atLeast, atMost) => {
    const { world, items } = deskWith("cd", "headphone");
    const [cd, headphone] = items;
    expect(cd && headphone).toBeTruthy();
    if (!cd || !headphone) {
      return;
    }
    cd.body.position.set(0, -1.65, cd.body.position.z);
    headphone.body.position.set(0, 0.1, headphone.body.position.z);
    settleDesk(world, 3);
    const hold = startHold(world, cd);
    let highest = 0;
    for (let frame = 0; frame < 90; frame += 1) {
      const left = 1 - Math.min(1, frame / 30);
      holdFrame(world, hold, 0, -1.65 + travel * (1 - left ** 3), 60);
      highest = Math.max(highest, lowest(cd.body));
    }
    expect(highest).toBeLessThan(atMost);
    expect(lowest(cd.body)).toBeGreaterThan(atLeast);
    expect(highest - lowest(cd.body)).toBeLessThan(0.03);
  });

  it.each<[DeskModelKind, DeskModelKind]>([
    ["cd", "memo"],
    ["memo", "cd"],
    ["notebook", "memo"],
  ])("%s を %s のどこへ落としても、突き抜けて下へ入らない", (upper, lower) => {
    for (const [x, y] of [-0.3, -0.15, 0, 0.15, 0.3].flatMap((dx) =>
      [-0.4, -0.2, 0, 0.2, 0.4].map((dy): [number, number] => [dx, dy]),
    )) {
      const { world, items } = deskWith(upper, lower);
      const [over, under] = items;
      if (!over || !under) {
        continue;
      }
      under.body.position.x = 0;
      under.body.position.y = 0;
      over.body.position.x = 0;
      over.body.position.y = 2.5;
      settleDesk(world, 3);
      const hold = startHold(world, over);
      for (let frame = 0; frame < 60; frame += 1) {
        holdFrame(world, hold, x, y, 60);
      }
      endHold(world, hold, false);
      settleDesk(world, 3);
      const underneath = over.body.position.z < under.body.position.z;
      expect(underneath, `${x}, ${y}`).toBe(false);
    }
  });
});
