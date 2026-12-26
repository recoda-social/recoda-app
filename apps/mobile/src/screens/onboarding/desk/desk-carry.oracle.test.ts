/**
 * このオラクルは、机の上の物を指で運ぶときの 3 つの約束を受け持つ。壁のある物は壁の外へ出ない。ノートに載った物は、
 * ゆっくり運べば一緒に運ばれ、素早く引き抜けばその場に残る。carriesLoad は、物が載っているかを眠りに関係なく答える。
 * desk-physics-sim.ts で画面と同じ手順で持ち・運び・離した体の位置と、carriesLoad の返り値で確かめる。
 * desk-walls.ts の addWalls、hand.ts の Hand、grip.ts の Grip、support-height.ts の carriesLoad、desk-world.ts の DeskWorld を受け持つ。
 *
 * ```ts
 * holdFrame(world, hold, x, y, fps); endHold(world, hold, throwIt); settleDesk(world, 8)
 *   // → ノート以外の物の外接箱は、どのフレームでも、止まったあとも、壁の外へ 0.01（1.5 mm）より出ない
 * holdFrame(world, notebookHold, x, y, 60) // ノートを 1.6 まっすぐ運んで、その場で離す
 *   // → 載った物の移動 ≥ 0.9 × ノートの移動: 2 単位/s 以下のとき
 *   // → 載った物の移動 ≤ 1/3 × ノートの移動: 12 単位/s のとき
 * carriesLoad(world, notebook.body) // → true: CD が載っているとき（両方眠っていても）
 * carriesLoad(world, notebook.body) // → false: 何も載っていないとき
 * ```
 *
 * 止まって眠ったノートの上の CD は、まだ載っている。それなのに、なぜ直前の接点（world.touches）に二つの接点が無いのか。
 * DeskWorld は、両方とも眠っている体の組を当たりの候補から外すので、眠った積み重ねには接点が作られない。
 * 接点だけを読む判定は、画面では載っている積み重ねを「何も載っていない」と答え、持ったノートを 21 mm 持ち上げてしまう。
 *
 * 動く部分は三つある。壁は、addWalls が物ごとの当たりの組（bit）で置く 4 枚の平面で、その物だけが当たる。
 * 滑りは、contact-solver.ts が、押し合う力 × 摩擦係数（2 つの表面から決まる）を摩擦の上限にすること。
 * 眠りは、DeskWorld が、0.5 s ほとんど動かなかった触れ合う体のまとまりを眠らせること。
 *
 * 法則は三つ。壁: 1〜3 回のどんなドラッグ（6 つのどれを持っても、物へ向けても点へ向けても、振っても、20・30・60 fps でも、
 * 投げても置いても）のあとでも、ノート以外の物の外接箱は、どのフレームでも、止まったあとも、壁を 0.01 より越えない
 * （addWalls の「body だけが当たる、見えない壁」）。運ぶか引き抜くか: ノートに載った CD・カセット・万年筆・メモを、
 * どの向きにでも 1.6 運ぶと、載った物がノートの移動についてくる割合は、2 単位/s 以下で 0.9 以上、12 単位/s で 1/3 以下、
 * 遅い方の割合は速い方の割合 − 0.05 以上（hand.ts の「ゆっくり運ぶと上の物も一緒に運ばれ…素早く引き抜くと、
 * 上の物はその場に残って机へ落ちる」）。carriesLoad: 止まった積み重ねで、carriesLoad(world, 下の物) は、上に物が
 * 載っているときに限って true。両方が眠っていても、机のほかの所で物が動いていても変わらない。間違えやすい所は、
 * 振りながら壁へ押し付ける速いドラッグ、ノートの角の向きへの引き抜き、眠った積み重ねの三つ。壊れると、利用者には、
 * 物が画面の縁から少しはみ出し、引き抜いたはずの物がノートの角に乗ったまま運ばれ、載った物ごとノートが浮いて見える。
 *
 * モデルは計画だけを読む。壁は、ドラッグごとに「フレームの間」と「止まったあと」の 2 つの確かめる所と上限 0.01 を返す。
 * 運ぶか引き抜くかは、二つの速さそれぞれの割合の上限・下限と、遅い方と速い方の差の許し 0.05 を返す。carriesLoad は、
 * 上の物があるかどうかを返す。ドライバーは、壁では wallEscape を毎フレーム測って、ドラッグごとの最も深い値だけを記録する
 * （最大を記録すれば、どのフレームでもの言い分を確かめるのに足りる）。運ぶか引き抜くかでは、離して止まったあとの、
 * 運んだ向きへの移動の比を記録する。carriesLoad では、持つ前に画面が進める 1 フレーム（4 歩）のあとの返り値と、
 * そのときの眠りの状態を記録する。投げた例外は記録し、確かめる所はどの法則でもそれを違反とする。
 *
 * 限り。外接箱で測るので、形が壁を越えた長さそのものではなく、それ以上を測る（箱と多角柱の外接箱は角の点で決まるので、
 * 外接箱が越えれば形の角も越えている）。ドラッグは、直線に決まった振り（正弦）を足した道だけで、フレームの間隔は一定。
 * 運ぶか引き抜くかは、ノートと載せた物だけを机に残し、載せた物の壁も外して測る（1.6 の移動は幅 2.3 の机の中に収まらず、
 * 壁に当たった分は壁の法則が受け持つ）。載せる所はノートの外接箱の中心だけ。持つ前に積み重ねを起こして 1 フレーム進め、
 * carriesLoad が接点を見られる状態で持つ（眠ったままの判定は carriesLoad の法則が受け持つ）。向きは 1 度刻み。
 * carriesLoad の積み重ねは、机の中ほどに、ほかの物から離して置く。動いている物は、0.5 持ち上げて落とした 1 つだけ。
 */
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Body } from "cannon-es";
import fc from "fast-check";
import {
  DESK_HEIGHT,
  DESK_WIDTH,
  buildDesk,
  endHold,
  holdFrame,
  settleDesk,
  startHold,
  wallEscape,
} from "./desk-physics-sim.ts";
import type { DeskSim, DeskSimItem } from "./desk-physics-sim.ts";
import type { DeskModelKind } from "./materials.ts";
import { carriesLoad } from "./support-height.ts";

const SEEDS = [20_261_221];
const DECISION = "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21";
/** 物理の 1 歩と、画面の 1 フレーム（60 fps）の歩数。 */
const STEP = 1 / 240;
const STEPS_PER_FRAME = 4;
/** 1 本の物理の履歴は 10〜300 ms。縮める時間を、この半分までに抑える。 */
const TIMEOUT = 30_000;

const L_WALLS = "壁: ノート以外の物は、どのフレームでも、止まったあとも、壁の外へ 0.01 より出ない";
const L_CARRY = "運ぶか引き抜くか: ゆっくりなら載った物も運ばれ、素早く引き抜くと残る";
const L_LOAD = "carriesLoad: 物が載っているときに限って true（眠りに関係なく）";

// ---------------------------------------------------------------------------
// 共通: 観測を読む道具と、机から物を外す道具（モデルは使わない）
// ---------------------------------------------------------------------------

/** 壁の観測（ドラッグごとの、最も深く壁を越えた長さと、その物）。 */
type WallReading = { drag: number; depth: number; kind: string };
/** 運ぶか引き抜くかの観測（指の速さごとの、ついてきた割合）。 */
type ShareReading = { speed: number; share: number; loaded: boolean };
/** 机の上の点（場面の単位）。 */
type Point = { x: number; y: number };

function readWall(value: unknown): WallReading | undefined {
  if (
    typeof value === "object" &&
    value !== null &&
    "drag" in value &&
    "depth" in value &&
    "kind" in value &&
    typeof value.drag === "number" &&
    typeof value.depth === "number" &&
    typeof value.kind === "string"
  ) {
    return { drag: value.drag, depth: value.depth, kind: value.kind };
  }
  return undefined;
}

function readShare(value: unknown): ShareReading | undefined {
  if (
    typeof value === "object" &&
    value !== null &&
    "speed" in value &&
    "share" in value &&
    "loaded" in value &&
    typeof value.speed === "number" &&
    typeof value.share === "number" &&
    typeof value.loaded === "boolean"
  ) {
    return { speed: value.speed, share: value.share, loaded: value.loaded };
  }
  return undefined;
}

/** 例外の観測があれば、その法則の違反にする（どの呼び出しも投げてはならない）。 */
function thrownIn(trace: ReadonlyArray<Observation>, law: string): Verdict | undefined {
  const thrown = trace.find((observation) => observation.checkpoint === "threw");
  return thrown ? violation("threw", "threw: " + String(thrown.value), law) : undefined;
}

function itemOf(sim: DeskSim, kind: DeskModelKind): DeskSimItem | Error {
  return sim.items.find((item) => item.kind === kind) ?? new Error("no " + kind + " on the desk");
}

/**
 * kinds の物だけを机に残す。外した物の壁も外す。keepWalls が false なら、残した物の壁も外す。
 * 壁は、その物の当たりの組（collisionFilterGroup から机との組 1 を除いたもの）だけに当たる、重さ 0 の体。
 */
function keepOnly(sim: DeskSim, kinds: ReadonlyArray<DeskModelKind>, keepWalls: boolean): void {
  for (const item of sim.items) {
    const kept = kinds.includes(item.kind);
    if (!kept) {
      sim.world.removeBody(item.body);
    }
    if ((kept && keepWalls) || item.bounds === null) {
      continue;
    }
    const wallGroup = item.body.collisionFilterGroup - 1;
    // 外しながら world.bodies をたどらないよう、先に壁を集める
    const walls = sim.world.bodies.filter(
      (body) => body.mass === 0 && body.collisionFilterGroup === wallGroup,
    );
    for (const wall of walls) {
      sim.world.removeBody(wall);
    }
  }
}

function stepFrame(sim: DeskSim): void {
  for (let step = 0; step < STEPS_PER_FRAME; step += 1) {
    sim.world.step(STEP);
  }
}

// ---------------------------------------------------------------------------
// 法則 1: 壁
// ---------------------------------------------------------------------------

type Fps = 20 | 30 | 60;

/**
 * 1 回のドラッグ。item・other は DESK_KINDS の番号。toward が object なら、other の今の位置から
 * (offsetX, offsetY) / 10 ずらした所へ、point なら机の幅・高さの (pointX, pointY) × 0.065 の所へ運ぶ
 * （±10 で机の 1.3 倍。|8| 以上は壁の外）。seconds10 は運ぶ時間（0.1 s 単位）。
 */
type Drag = {
  item: number;
  toward: "object" | "point";
  other: number;
  offsetX: number;
  offsetY: number;
  pointX: number;
  pointY: number;
  shake: boolean;
  fps: Fps;
  throwIt: boolean;
  seconds10: number;
};
type WallHistory = { drags: Array<Drag> };
/** モデル: ドラッグごとに、確かめる所と上限。 */
type WallOwed = Array<{ drag: number; checkpoint: "frames" | "rest"; bound: number }>;

/** 壁を越えてよい長さ（場面の単位。1.5 mm）。 */
const WALL_TOLERANCE = 0.01;

const dragArbitrary: fc.Arbitrary<Drag> = fc.record({
  item: fc.integer({ min: 0, max: 5 }),
  toward: fc.constantFrom<"object" | "point">("object", "point"),
  other: fc.integer({ min: 0, max: 5 }),
  offsetX: fc.integer({ min: -3, max: 3 }),
  offsetY: fc.integer({ min: -3, max: 3 }),
  pointX: fc.integer({ min: -10, max: 10 }),
  pointY: fc.integer({ min: -10, max: 10 }),
  shake: fc.boolean(),
  fps: fc.constantFrom<Fps>(20, 30, 60),
  throwIt: fc.boolean(),
  seconds10: fc.integer({ min: 4, max: 18 }),
});
const wallArbitrary: fc.Arbitrary<WallHistory> = fc.record({
  drags: fc.array(dragArbitrary, { minLength: 1, maxLength: 3 }),
});

const PAST_THE_WALL = 8;

function wallStates(plan: WallHistory): Array<string> {
  const states: Array<string> = [];
  const some = (test: (drag: Drag) => boolean) => plan.drags.some(test);
  if (some((drag) => drag.toward === "object" && drag.other !== drag.item)) {
    states.push("toward another object");
  }
  if (
    some(
      (drag) =>
        drag.toward === "point" &&
        Math.max(Math.abs(drag.pointX), Math.abs(drag.pointY)) >= PAST_THE_WALL,
    )
  ) {
    states.push("past the wall");
  }
  if (some((drag) => drag.shake)) {
    states.push("shaken");
  }
  if (some((drag) => drag.throwIt)) {
    states.push("thrown");
  }
  if (plan.drags.length === 3) {
    states.push("three drags");
  }
  if (some((drag) => drag.fps === 20)) {
    states.push("20 fps");
  }
  return states;
}

/** 振るときの、指の道に足す揺れ（u は運んだ割合 0〜1）。 */
function shakeAt(u: number): Point {
  return { x: Math.sin(u * 40) * 0.35, y: Math.cos(u * 33) * 0.25 };
}

function runDrag(
  sim: DeskSim,
  drag: Drag,
  index: number,
  observe: (checkpoint: string, value: unknown) => void,
): void {
  const item = sim.items[drag.item];
  const other = sim.items[drag.other];
  if (!item || !other) {
    observe("threw", "no item " + String(drag.item) + " or " + String(drag.other));
    return;
  }
  const start = { x: item.body.position.x, y: item.body.position.y };
  const goal =
    drag.toward === "object"
      ? {
          x: other.body.position.x + drag.offsetX / 10,
          y: other.body.position.y + drag.offsetY / 10,
        }
      : { x: drag.pointX * 0.065 * DESK_WIDTH, y: drag.pointY * 0.065 * DESK_HEIGHT };
  const frames = Math.max(1, Math.round((drag.seconds10 / 10) * drag.fps));
  const hold = startHold(sim.world, item);
  let worst = { depth: 0, kind: "none", frame: -1 };
  for (let frame = 0; frame < frames; frame += 1) {
    const u = (frame + 1) / frames;
    const wobble = drag.shake ? shakeAt(u) : { x: 0, y: 0 };
    holdFrame(
      sim.world,
      hold,
      start.x + (goal.x - start.x) * u + wobble.x,
      start.y + (goal.y - start.y) * u + wobble.y,
      drag.fps,
    );
    const escape = wallEscape(sim);
    if (escape.depth > worst.depth) {
      worst = { depth: escape.depth, kind: escape.kind ?? "none", frame };
    }
  }
  observe("frames", { drag: index, held: item.kind, ...worst });
  endHold(sim.world, hold, drag.throwIt);
  settleDesk(sim.world, 8);
  const rest = wallEscape(sim);
  observe("rest", { drag: index, held: item.kind, depth: rest.depth, kind: rest.kind ?? "none" });
}

/** 既定の置き方から、cd を、隣のヘッドホンの上へ、振らずにゆっくり置く。 */
const GENTLE_DRAG: Drag = {
  item: 0,
  toward: "object",
  other: 1,
  offsetX: 0,
  offsetY: 0,
  pointX: 0,
  pointY: 0,
  shake: false,
  fps: 60,
  throwIt: false,
  seconds10: 10,
};

oracleProperty<WallHistory, WallOwed>({
  id: "desk-carry/walls",
  owns: [
    "src/screens/onboarding/desk/desk-walls.ts#addWalls",
    "src/screens/onboarding/desk/hand.ts#Hand",
    "src/screens/onboarding/desk/desk-world.ts#DeskWorld",
  ],
  timeout: TIMEOUT,
  law: {
    statement:
      "1〜3 回のどんなドラッグ（6 つのどれを持っても、物へ向けても点へ向けても、振っても振らなくても、20・30・60 fps で、投げても置いても）のあとでも、ノート以外のどの物の外接箱も、どのフレームでも、止まったあとも、その物の壁を 0.01 単位（1.5 mm）より越えない。どの呼び出しも投げない。",
    authority:
      "desk-walls.ts addWalls の JSDoc「body だけが当たる、見えない壁を 4 枚置く」。" +
      DECISION +
      ": 壁のある物は、どのフレームでも、止まったあとも、壁の外へ 0.01 単位（1.5 mm）より出ない。",
    limits:
      "外接箱で測る（形の角が越えた長さ以上を測る）。ドラッグは直線に決まった正弦の振りを足した道だけで、フレームの間隔は一定。既定の置き方から始め、ドラッグは 3 回まで。",
  },
  histories: {
    arbitrary: wallArbitrary,
    states: ["toward another object", "past the wall", "shaken", "thrown", "three drags"],
    measured: ["20 fps"],
    runs: 4,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "set the cd down on the headphone",
        enters: ["toward another object"],
        build: (): WallHistory => ({ drags: [GENTLE_DRAG] }),
      },
      {
        name: "shake three objects past the walls and throw them",
        enters: ["past the wall", "shaken", "thrown", "three drags"],
        build: (): WallHistory => ({
          drags: [
            {
              ...GENTLE_DRAG,
              item: 3,
              toward: "point",
              pointX: 10,
              pointY: -4,
              shake: true,
              fps: 30,
              throwIt: true,
              seconds10: 6,
            },
            {
              ...GENTLE_DRAG,
              item: 4,
              toward: "point",
              pointX: -10,
              pointY: -10,
              shake: true,
              fps: 20,
              throwIt: true,
              seconds10: 8,
            },
            {
              ...GENTLE_DRAG,
              item: 2,
              toward: "point",
              pointX: -10,
              pointY: 8,
              shake: true,
              fps: 60,
              throwIt: false,
              seconds10: 12,
            },
          ],
        }),
      },
    ],
  },
  reached: (plan) => wallStates(plan),
  // モデル: 壁の位置は物ごとに違っても、越えてよい長さはどの物も 0.01。ドラッグごとに 2 つの確かめる所がある
  model: (plan): WallOwed =>
    plan.drags.flatMap((_, drag): WallOwed => [
      { drag, checkpoint: "frames", bound: WALL_TOLERANCE },
      { drag, checkpoint: "rest", bound: WALL_TOLERANCE },
    ]),
  driver: (plan, observe) => {
    try {
      const sim = buildDesk();
      settleDesk(sim.world, 3);
      plan.drags.forEach((drag, index) => runDrag(sim, drag, index, observe));
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_plan, trace, owed): Verdict => {
    const thrown = thrownIn(trace, L_WALLS);
    if (thrown) {
      return thrown;
    }
    for (const { drag, checkpoint, bound } of owed) {
      const seen = trace
        .filter((observation) => observation.checkpoint === checkpoint)
        .map((observation) => readWall(observation.value))
        .find((reading) => reading?.drag === drag);
      if (!seen) {
        return violation(checkpoint, "drag " + String(drag) + ": no observation", L_WALLS);
      }
      if (!(seen.depth <= bound)) {
        return violation(
          checkpoint,
          "drag " +
            String(drag) +
            ": " +
            seen.kind +
            " passed its wall by " +
            String(seen.depth) +
            " units (" +
            (checkpoint === "frames" ? "while held" : "after settling") +
            ")",
          L_WALLS,
          { actual: seen, expected: { drag, atMost: bound } },
        );
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "a resting cd left 3 mm past its wall",
      law: L_WALLS,
      difference: "after settling",
      history: { constructed: "set the cd down on the headphone" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "rest"
            ? { checkpoint: "rest", value: { drag: 0, held: "cd", depth: 0.02, kind: "cd" } }
            : observation,
        ),
    },
    {
      name: "a drag that throws",
      law: L_WALLS,
      difference: "threw",
      history: { constructed: "set the cd down on the headphone" },
      corrupt: (trace) => [...trace, { checkpoint: "threw", value: "Error: broken step" }],
    },
  ],
});

// ---------------------------------------------------------------------------
// 法則 2: 運ぶか引き抜くか
// ---------------------------------------------------------------------------

type CarryUpper = "cd" | "cassette" | "pen" | "memo";
/** 指の速さ（場面の単位/s）。 */
const CARRY_SPEEDS = [0.5, 1, 2, 4, 8, 12];
/** 遅い方 < 速い方 の 15 組。 */
const SPEED_PAIRS: ReadonlyArray<{ slow: number; fast: number }> = CARRY_SPEEDS.flatMap(
  (slow, index) => CARRY_SPEEDS.slice(index + 1).map((fast) => ({ slow, fast })),
);
/** ノートを運ぶ長さ（場面の単位）。 */
const CARRY_DISTANCE = 1.6;
const CARRY_FPS = 60;
/** 運び終えてから、離すまでに止めておくフレーム数。 */
const CARRY_HOLD_FRAMES = 12;

/** direction は運ぶ向き（度。+x から反時計回り）、pair は SPEED_PAIRS の番号。 */
type CarryHistory = { upper: CarryUpper; direction: number; pair: number };
type CarryPlan = { upper: CarryUpper; direction: number; slow: number; fast: number };
/** モデル: 速さごとの、ついてくる割合の下限・上限（null は約束なし）と、遅い方と速い方の差の許し。 */
type CarryBound = { speed: number; atLeast: number | null; atMost: number | null };
type CarryOwed = { bounds: Array<CarryBound>; slack: number };

const carryArbitrary: fc.Arbitrary<CarryHistory> = fc.record({
  upper: fc.constantFrom<CarryUpper>("cd", "cassette", "pen", "memo"),
  direction: fc.integer({ min: 0, max: 359 }),
  pair: fc.integer({ min: 0, max: SPEED_PAIRS.length - 1 }),
});

function resolveCarry(history: CarryHistory): CarryPlan {
  const pair = SPEED_PAIRS[history.pair] ?? { slow: CARRY_SPEEDS[0] ?? 0.5, fast: 12 };
  return { upper: history.upper, direction: history.direction, slow: pair.slow, fast: pair.fast };
}

/**
 * hand.ts の約束を、速さから割合の範囲へ写す。2 単位/s 以下は「ゆっくり運ぶ」で 0.9 以上、
 * 12 単位/sは「素早く引き抜く」で 1/3 以下。そのあいだの速さは、
 * 遅い方より大きくついてこないことだけを約束する。
 */
function carryBound(speed: number): CarryBound {
  return { speed, atLeast: speed <= 2 ? 0.9 : null, atMost: speed >= 12 ? 1 / 3 : null };
}

/** ノートの外接箱の中心に upper を載せ、止まったあと、speed でノートを運んで離し、止まったあとの割合を返す。 */
function carryShare(plan: CarryPlan, speed: number): { share: number; loaded: boolean } | Error {
  const sim = buildDesk();
  keepOnly(sim, ["notebook", plan.upper], false);
  const notebook = itemOf(sim, "notebook");
  const upper = itemOf(sim, plan.upper);
  if (notebook instanceof Error) {
    return notebook;
  }
  if (upper instanceof Error) {
    return upper;
  }
  notebook.body.position.set(0, 0, notebook.half);
  notebook.body.updateAABB();
  const { lowerBound: low, upperBound: high } = notebook.body.aabb;
  upper.body.position.set((low.x + high.x) / 2, (low.y + high.y) / 2, high.z + upper.half + 0.002);
  settleDesk(sim.world, 3);
  // 眠った積み重ねの判定は carriesLoad の法則が受け持つ。ここでは起こして 1 フレーム進め、接点がある状態で持つ
  notebook.body.wakeUp();
  upper.body.wakeUp();
  stepFrame(sim);
  const angle = (plan.direction * Math.PI) / 180;
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  const notebookStart = { x: notebook.body.position.x, y: notebook.body.position.y };
  const upperStart = { x: upper.body.position.x, y: upper.body.position.y };
  const hold = startHold(sim.world, notebook);
  const frames = Math.max(2, Math.round((CARRY_DISTANCE / speed) * CARRY_FPS));
  for (let frame = 1; frame <= frames + CARRY_HOLD_FRAMES; frame += 1) {
    const reach = (CARRY_DISTANCE * Math.min(frame, frames)) / frames;
    holdFrame(
      sim.world,
      hold,
      notebookStart.x + along.x * reach,
      notebookStart.y + along.y * reach,
      CARRY_FPS,
    );
  }
  endHold(sim.world, hold, false);
  settleDesk(sim.world, 6);
  const moved = (body: Body, from: Point) =>
    (body.position.x - from.x) * along.x + (body.position.y - from.y) * along.y;
  return {
    share: moved(upper.body, upperStart) / moved(notebook.body, notebookStart),
    loaded: hold.loaded,
  };
}

function sharesIn(trace: ReadonlyArray<Observation>): Array<ShareReading> {
  return trace.flatMap((observation) => {
    const reading = observation.checkpoint === "share" ? readShare(observation.value) : undefined;
    return reading ? [reading] : [];
  });
}

oracleProperty<CarryHistory, CarryOwed, CarryPlan>({
  id: "desk-carry/carry-or-pull-out",
  owns: [
    "src/screens/onboarding/desk/hand.ts#Hand",
    "src/screens/onboarding/desk/grip.ts#Grip",
    "src/screens/onboarding/desk/desk-world.ts#DeskWorld",
  ],
  timeout: TIMEOUT,
  law: {
    statement:
      "ノートに載って止まった CD・カセット・万年筆・メモを、どの向きにでも、ノートを 60 fps で 1.6 単位まっすぐ運んでその場で離すと、載った物がノートの移動についてくる割合は、指の速さ 2 単位/s 以下で 0.9 以上、12 単位/s で 1/3 以下、速さ {0.5, 1, 2, 4, 8, 12} のどの 2 つ（遅い < 速い）でも 割合(遅い) ≥ 割合(速い) − 0.05。どの呼び出しも投げない。",
    authority:
      "hand.ts の冒頭の JSDoc「ゆっくり運ぶと上の物も一緒に運ばれ、急に止めると慣性で前へ滑り、振ると振り落とされる。素早く引き抜くと、上の物はその場に残って机へ落ちる」。" +
      DECISION +
      ": 2 単位/s 以下で 0.9 以上、12 単位/s 以上で 1/3 以下、遅い方は速い方 − 0.05 以上。",
    limits:
      "ノートと載せた物だけを机に残し、載せた物の壁も外す（1.6 の移動は幅 2.3 の机に収まらない。壁は壁の法則が受け持つ）。載せる所はノートの外接箱の中心だけ。持つ前に積み重ねを起こして 1 フレーム進め、carriesLoad が接点を見られる状態で持つ（眠ったままの判定は carriesLoad の法則が受け持つ）。向きは 1 度刻み。",
  },
  histories: {
    arbitrary: carryArbitrary,
    states: ["carried", "pulled out", "diagonal"],
    measured: ["grabbed as loaded"],
    runs: 4,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "cd along x: 0.5 then 12",
        enters: ["carried", "pulled out"],
        build: (): CarryHistory => ({ upper: "cd", direction: 0, pair: 4 }),
      },
      {
        name: "pen toward a corner: 2 then 12",
        enters: ["carried", "pulled out", "diagonal"],
        build: (): CarryHistory => ({ upper: "pen", direction: 315, pair: 11 }),
      },
    ],
  },
  resolve: resolveCarry,
  reached: (plan, trace) => {
    const states: Array<string> = [];
    if (plan.slow <= 2) {
      states.push("carried");
    }
    if (plan.fast >= 12) {
      states.push("pulled out");
    }
    if (plan.direction % 90 !== 0) {
      states.push("diagonal");
    }
    if (sharesIn(trace).some((reading) => reading.loaded)) {
      states.push("grabbed as loaded");
    }
    return states;
  },
  model: (plan): CarryOwed => ({
    bounds: [carryBound(plan.slow), carryBound(plan.fast)],
    slack: 0.05,
  }),
  driver: (plan, observe) => {
    try {
      for (const speed of [plan.slow, plan.fast]) {
        const result = carryShare(plan, speed);
        if (result instanceof Error) {
          observe("threw", String(result));
          return;
        }
        observe("share", { speed, share: result.share, loaded: result.loaded });
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (plan, trace, owed): Verdict => {
    const thrown = thrownIn(trace, L_CARRY);
    if (thrown) {
      return thrown;
    }
    const shares: Array<number> = [];
    for (const bound of owed.bounds) {
      const share = sharesIn(trace).find((reading) => reading.speed === bound.speed)?.share;
      if (share === undefined || Number.isNaN(share)) {
        return violation("share", "speed " + String(bound.speed) + ": no share observed", L_CARRY);
      }
      if (
        (bound.atLeast !== null && share < bound.atLeast) ||
        (bound.atMost !== null && share > bound.atMost)
      ) {
        return violation(
          "share",
          "speed " + String(bound.speed) + ": share " + share.toFixed(3) + " is outside its bound",
          L_CARRY,
          { actual: { speed: bound.speed, share }, expected: bound },
        );
      }
      shares.push(share);
    }
    const [slow, fast] = shares;
    if (slow !== undefined && fast !== undefined && slow < fast - owed.slack) {
      return violation(
        "share",
        "share at " +
          String(plan.slow) +
          " (" +
          slow.toFixed(3) +
          ") is below share at " +
          String(plan.fast) +
          " (" +
          fast.toFixed(3) +
          ") − " +
          String(owed.slack),
        L_CARRY,
        { actual: { slow, fast }, expected: { slow: ">= " + String(fast - owed.slack), fast } },
      );
    }
    return pass;
  },
  calibrations: [
    {
      name: "a fast pull-out that drags the cd along",
      law: L_CARRY,
      difference: "speed 12",
      history: { constructed: "cd along x: 0.5 then 12" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "share" && readShare(observation.value)?.speed === 12
            ? { checkpoint: "share", value: { speed: 12, share: 0.6, loaded: true } }
            : observation,
        ),
    },
    {
      name: "a carry that throws",
      law: L_CARRY,
      difference: "threw",
      history: { constructed: "cd along x: 0.5 then 12" },
      corrupt: (trace) => [...trace, { checkpoint: "threw", value: "Error: broken step" }],
    },
  ],
});

// ---------------------------------------------------------------------------
// 法則 3: carriesLoad
// ---------------------------------------------------------------------------

type LoadUpper = "cd" | "cassette" | "pen" | "memo" | "headphone" | "none";
/**
 * lower の上に upper を載せた積み重ね（none は何も載せない）。phase は、止まって眠ったままか（asleep）、
 * 止まったあと起こしたか（woken）。mover は、積み重ねから離れた所で、ほかの物が 1 つ動いているか。
 */
type LoadHistory =
  | { lower: "notebook"; upper: LoadUpper; phase: "asleep" | "woken"; mover: boolean }
  | {
      lower: "cassette";
      upper: Exclude<LoadUpper, "cassette">;
      phase: "asleep" | "woken";
      mover: boolean;
    };
type LoadOwed = { carriesLoad: boolean };

const phaseArbitrary = fc.constantFrom<"asleep" | "woken">("asleep", "woken");
// 下と上が同じ物の積み重ねは無いので、下の物ごとに、上に載せられる物を分ける
const loadArbitrary: fc.Arbitrary<LoadHistory> = fc.oneof(
  fc.record({
    lower: fc.constant<"notebook">("notebook"),
    upper: fc.constantFrom<LoadUpper>("cd", "cassette", "pen", "memo", "headphone", "none"),
    phase: phaseArbitrary,
    mover: fc.boolean(),
  }),
  fc.record({
    lower: fc.constant<"cassette">("cassette"),
    upper: fc.constantFrom<Exclude<LoadUpper, "cassette">>(
      "cd",
      "pen",
      "memo",
      "headphone",
      "none",
    ),
    phase: phaseArbitrary,
    mover: fc.boolean(),
  }),
);

/** 積み重ねに使わない物のうち、動かす 1 つ。 */
const MOVER_ORDER: ReadonlyArray<DeskModelKind> = ["pen", "memo", "cd", "headphone"];
const STACK_AT = { x: 0, y: -0.6 };
const MOVER_AT = { x: 0, y: 1.6 };
const MOVER_DROP = 0.5;

function isAsleep(body: Body): boolean {
  return body.sleepState === Body.SLEEPING;
}

function runStack(plan: LoadHistory, observe: (checkpoint: string, value: unknown) => void): void {
  const sim = buildDesk();
  const upperKind = plan.upper === "none" ? null : plan.upper;
  const moverKind = plan.mover
    ? (MOVER_ORDER.find((kind) => kind !== plan.lower && kind !== upperKind) ?? null)
    : null;
  const kept: Array<DeskModelKind> = [plan.lower];
  for (const kind of [upperKind, moverKind]) {
    if (kind) {
      kept.push(kind);
    }
  }
  keepOnly(sim, kept, true);
  const lower = itemOf(sim, plan.lower);
  if (lower instanceof Error) {
    observe("threw", String(lower));
    return;
  }
  lower.body.position.set(STACK_AT.x, STACK_AT.y, lower.half);
  lower.body.updateAABB();
  const { lowerBound: low, upperBound: high } = lower.body.aabb;
  const upper = upperKind ? itemOf(sim, upperKind) : null;
  if (upper instanceof Error) {
    observe("threw", String(upper));
    return;
  }
  upper?.body.position.set((low.x + high.x) / 2, (low.y + high.y) / 2, high.z + upper.half + 0.002);
  const mover = moverKind ? itemOf(sim, moverKind) : null;
  if (mover instanceof Error) {
    observe("threw", String(mover));
    return;
  }
  mover?.body.position.set(MOVER_AT.x, MOVER_AT.y, mover.half);
  settleDesk(sim.world, 8);
  if (plan.phase === "woken") {
    lower.body.wakeUp();
    upper?.body.wakeUp();
  }
  if (mover) {
    mover.body.position.z += MOVER_DROP;
    mover.body.wakeUp();
  }
  // 画面は、持つ前にも毎フレーム物理を進める
  stepFrame(sim);
  const stack = upper ? [lower.body, upper.body] : [lower.body];
  observe(
    "reach",
    upper ? (stack.every(isAsleep) ? "stack asleep" : "stack awake") : "nothing on top",
  );
  if (mover && !isAsleep(mover.body)) {
    observe("reach", "another object moving");
  }
  observe("carriesLoad", carriesLoad(sim.world, lower.body));
}

oracleProperty<LoadHistory, LoadOwed>({
  id: "desk-carry/carries-load",
  owns: [
    "src/screens/onboarding/desk/support-height.ts#carriesLoad",
    "src/screens/onboarding/desk/desk-world.ts#DeskWorld",
  ],
  timeout: TIMEOUT,
  law: {
    statement:
      "ノートかカセットの上に、CD・カセット・万年筆・メモ・ヘッドホンのどれかを載せた（または何も載せない）積み重ねが止まったあと、両方が眠っていても起きていても、机のほかの所で物が動いていてもいなくても、carriesLoad(world, 下の物の body) は、上に物が載っているときに限って true を返す。どの呼び出しも投げない。",
    authority:
      "support-height.ts carriesLoad の JSDoc「body の上に、ほかの動く物が載っているか」。" +
      DECISION +
      ": 物が載った物を持ち上げるときは、いつも LOADED_LIFT（約 2 mm）だけ持ち上げる。だから判定は眠りに左右されてはならない。",
    limits:
      "積み重ねは机の中ほどに、ほかの物から離して置き、上の物は下の物の外接箱の中心に置く。止まってから、画面が持つ前に進める 1 フレーム（4 歩）のあとで尋ねる。動いている物は、0.5 持ち上げて落とした 1 つだけ。",
  },
  histories: {
    arbitrary: loadArbitrary,
    states: ["stack asleep", "stack awake", "nothing on top", "another object moving"],
    runs: 6,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "cd asleep on the notebook",
        enters: ["stack asleep"],
        build: (): LoadHistory => ({
          lower: "notebook",
          upper: "cd",
          phase: "asleep",
          mover: false,
        }),
      },
      {
        name: "headphone on the cassette, woken, pen falling",
        enters: ["stack awake", "another object moving"],
        build: (): LoadHistory => ({
          lower: "cassette",
          upper: "headphone",
          phase: "woken",
          mover: true,
        }),
      },
      {
        name: "bare notebook asleep",
        enters: ["nothing on top"],
        build: (): LoadHistory => ({
          lower: "notebook",
          upper: "none",
          phase: "asleep",
          mover: false,
        }),
      },
      {
        name: "memo asleep on the cassette, pen falling",
        enters: ["stack asleep", "another object moving"],
        build: (): LoadHistory => ({
          lower: "cassette",
          upper: "memo",
          phase: "asleep",
          mover: true,
        }),
      },
    ],
  },
  // モデル: 載っているかどうかは、上に物を置いたかどうかだけで決まる。眠りも、ほかの物の動きも関係しない
  model: (plan): LoadOwed => ({ carriesLoad: plan.upper !== "none" }),
  driver: (plan, observe) => {
    try {
      runStack(plan, observe);
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (plan, trace, owed): Verdict => {
    const thrown = thrownIn(trace, L_LOAD);
    if (thrown) {
      return thrown;
    }
    const seen = trace.find((observation) => observation.checkpoint === "carriesLoad");
    if (!seen) {
      return violation("carriesLoad", "carriesLoad was not observed", L_LOAD);
    }
    return (
      differs(
        "carriesLoad",
        L_LOAD,
        seen.value,
        owed.carriesLoad,
        "carriesLoad(world, " +
          plan.lower +
          ") with " +
          plan.upper +
          " on top (" +
          plan.phase +
          ")",
      ) ?? pass
    );
  },
  calibrations: [
    {
      name: "a woken stack reported as bare",
      law: L_LOAD,
      difference: "headphone on top",
      history: { constructed: "headphone on the cassette, woken, pen falling" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "carriesLoad"
            ? { checkpoint: "carriesLoad", value: false }
            : observation,
        ),
    },
    {
      name: "a bare notebook reported as loaded",
      law: L_LOAD,
      difference: "none on top",
      history: { constructed: "bare notebook asleep" },
      corrupt: (trace) =>
        trace.map((observation) =>
          observation.checkpoint === "carriesLoad"
            ? { checkpoint: "carriesLoad", value: true }
            : observation,
        ),
    },
  ],
});
