/**
 * このオラクルは、ノートの表紙とページが、机の上の物を突き抜けないことを守る。
 * 表紙とページは、綴じ目を軸に回る板として当たりを持つ。回す前に、ほかの物に当たらずに回れる角度を
 * desk-body.ts の sweepLimit で求め、画面（notebook-action.ts）はその角度までしか回さない。
 *
 * ```ts
 * sweepLimit(world, "open" | "page", 軸, from, to)   // → 回れる角度
 * from から回れる角度まで、どの角度でも            // → 板はほかの物と 1 mm を超えて重ならない
 * 回れる角度が to より手前なら、その 0.06 rad 先    // → 板は物に当たる（手前で止まりすぎない）
 * 板の上に物が載っていれば                          // → 0.01 rad も回れない
 * ```
 *
 * 突き抜けると、めくったページが、ノートに置いたカセットや万年筆の上を通り抜け、物がページの下に隠れて見える。
 * 1 フレームに板を大きく動かすと物理エンジンは押し返せないので、回す前に回れる角度を決める。
 *
 * 重ならない: どの物を、ノートの右（ページの上）か、ノートの左の机か、どこにも置かずに、
 * 表紙かページを開く向き（0 → 倒しきる角度）か閉じる向き（倒しきった角度 → 0）へ回すとき、
 * from から sweepLimit が返す角度までのどの角度でも、板の当たりの箱は、ほかの物の形と 1 mm（0.0067）を超えて重ならない。
 * 止まりすぎない: 返す角度が to より手前なら、そこから 0.06 rad 先では、板はほかの物に当たる。
 * 載った物で止まる: ノートの右に置いた物があるとき、開く向きには 0.01 rad も回れない。
 * （Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21: 表紙とページは、載っている物や倒れる先の物を突き抜けない。）
 *
 * 履歴は、物（CD・ヘッドホン・メモ・万年筆・カセット）、置き方（右・左・無し）、置く位置のずらし、
 * 板（表紙・ページ）、向き（開く・閉じる）。ノートは机の真ん中寄りに置き、ほかの物は外す。
 * ドライバーは物を置いて止まるまで待ち、sweepLimit を呼び、板を 0.01 rad ずつ回して、cannon-es の接点の計算で
 * 板の箱とほかの物の重なりの深さを測る。モデルは、置き方と向きから、回れる角度に課す条件（法則）を返す。
 *
 * 限り: 画面のタップの扱い（回れなければタップで何もしない、途中で物が来たらページが待つ）は、
 * notebook-action.ts と desk-scene.ts にあり、WebGPU が要るので確かめない。ページの見た目の反り（弓なり）は、
 * 当たりの板には含めない。左に倒したページの上に載せた物は置かない。
 */
import { oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Narrowphase } from "cannon-es";
import type { Body, ContactEquation } from "cannon-es";
import fc from "fast-check";
import { buildDesk, settleDesk } from "./desk-physics-sim.ts";
import type { DeskSim, DeskSimItem } from "./desk-physics-sim.ts";

const AUTHORITY =
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21: 表紙とページは、載っている物や倒れる先の物を突き抜けない; " +
  "apps/mobile/src/screens/onboarding/desk/desk-body.ts の DeskBody.sweepLimit の JSDoc。";
const L_SWEEP =
  "N1 表紙とページは、回れる角度までのどの角度でも物と 1 mm を超えて重ならず、手前で止まりすぎず、載った物があれば回れない";

const SEEDS = [20_261_221];
/** 重なりとみなす深さ（場面の単位。1 mm）。 */
const OVERLAP_LIMIT = 0.0067;
/** 止まりすぎていないかを確かめる、返した角度の先の角度（rad）。 */
const BEYOND = 0.06;
/** 載った物で止まるとき、回ってよい角度（rad）。 */
const BLOCKED = 0.01;
/** 調べる角度の刻み（rad）。 */
const STEP = 0.01;
/** 表紙を倒しきる角度、ページを倒しきる角度（notebook-leaves.ts の COVER_OPEN_ANGLE と PAGE_MAX_ANGLE）。 */
const COVER_OPEN = Math.PI * 0.97;
const PAGE_OPEN = Math.PI * 0.955;
/** 表紙とページの軸（モデルの座標。GLB の Cover_Front と Page_01 の位置）。 */
const COVER_PIVOT: readonly [number, number, number] = [0, 0, 0.074];
const PAGE_PIVOT: readonly [number, number, number] = [0.01, 0, 0.058];
/** 閉じた表紙の上の面と、寝ているページの板の上の面の高さ（モデルの座標）。 */
const COVER_TOP = 0.089;
const PAGE_TOP = 0.082;

type Kind = "cd" | "headphone" | "memo" | "pen" | "cassette";
type Leaf = "open" | "page";
type LeafHistory = {
  kind: Kind;
  place: "right" | "left" | "none";
  /** 置く位置のずらし（0.1 単位）。右なら綴じ目からの距離と縦、左なら机のすき間と縦。 */
  u: number;
  v: number;
  leaf: Leaf;
  opening: boolean;
};

const historyArb: fc.Arbitrary<LeafHistory> = fc.record({
  kind: fc.constantFrom<Kind>("cd", "headphone", "memo", "pen", "cassette"),
  place: fc.constantFrom<LeafHistory["place"]>("right", "left", "none"),
  u: fc.integer({ min: 0, max: 6 }),
  v: fc.integer({ min: -4, max: 4 }),
  leaf: fc.constantFrom<Leaf>("open", "page"),
  opening: fc.boolean(),
});

const STATES = ["on-leaf", "beside", "free", "opening", "closing"];

function reachedOf(history: LeafHistory): Array<string> {
  return [
    history.place === "right" ? "on-leaf" : history.place === "left" ? "beside" : "free",
    history.opening ? "opening" : "closing",
  ];
}

const constructed = [
  {
    name: "cassette on the pages, page turned",
    enters: ["on-leaf", "opening"],
    build: (): LeafHistory => ({
      kind: "cassette",
      place: "right",
      u: 3,
      v: 0,
      leaf: "page",
      opening: true,
    }),
  },
  {
    name: "pen on the pages, cover closed onto it",
    enters: ["on-leaf", "closing"],
    build: (): LeafHistory => ({
      kind: "pen",
      place: "right",
      u: 2,
      v: 1,
      leaf: "open",
      opening: false,
    }),
  },
  {
    name: "headphone left of the notebook, cover opened onto it",
    enters: ["beside", "opening"],
    build: (): LeafHistory => ({
      kind: "headphone",
      place: "left",
      u: 0,
      v: 0,
      leaf: "open",
      opening: true,
    }),
  },
  {
    name: "nothing in the way, page closed",
    enters: ["free", "closing"],
    build: (): LeafHistory => ({
      kind: "cd",
      place: "none",
      u: 0,
      v: 0,
      leaf: "page",
      opening: false,
    }),
  },
];

/** モデル: 置き方と向きから、回れる角度に課す条件。 */
type LeafRule = {
  from: number;
  to: number;
  /** 開く向きで、板の上に物が載っている（少しも回れない）。 */
  mustBlock: boolean;
  /** 何も置いていない（倒しきれる）。 */
  mustReach: boolean;
};

function model(history: LeafHistory): LeafRule {
  const full = history.leaf === "open" ? COVER_OPEN : PAGE_OPEN;
  return {
    from: history.opening ? 0 : full,
    to: history.opening ? full : 0,
    mustBlock: history.place === "right" && history.opening,
    mustReach: history.place === "none",
  };
}

type LeafReading = {
  limit: number;
  /** from から limit まで回すあいだの、いちばん深い重なり。 */
  deepest: number;
  deepestAt: number;
  /** limit から先へ回して、初めて物に当たるまでの角度（0.5 rad まで当たらなければ Infinity、limit が to なら -1）。 */
  beyond: number;
};

function itemOf(sim: DeskSim, kind: string): DeskSimItem | null {
  return sim.items.find((item) => item.kind === kind) ?? null;
}

/** ノートと、置く物だけを残し、置く物の壁も外す。 */
function prepare(history: LeafHistory): { sim: DeskSim; notebook: DeskSimItem } | Error {
  const sim = buildDesk();
  const notebook = itemOf(sim, "notebook");
  const object = itemOf(sim, history.kind);
  if (!notebook || !object) {
    return new Error("desk item missing");
  }
  for (const body of sim.world.bodies.slice()) {
    const keep =
      body === notebook.body ||
      (body === object.body && history.place !== "none") ||
      (body.mass === 0 && body.collisionFilterGroup === 1);
    if (!keep) {
      sim.world.removeBody(body);
    }
  }
  // 置く物は、ノートを落ち着かせるあいだ、ノートから離しておく（元の場所に残すと、動かしたノートと重なり、
  // ノートが弾かれて裏返る）
  object.body.position.set(-0.8, 2, 0.5);
  object.body.aabbNeedsUpdate = true;
  notebook.body.position.set(0.6, -0.2, notebook.body.position.z);
  notebook.body.aabbNeedsUpdate = true;
  if (history.leaf === "page") {
    // ページに物をじかに載せる（閉じた表紙の上の面のままでは、ページとのあいだにすき間が空く）
    notebook.physics.poseGroup("right", [0, 0, PAGE_TOP - COVER_TOP], 0);
  }
  settleDesk(sim.world, 2);
  notebook.body.updateAABB();
  // 置く位置は、板を倒す前のノートから決める
  const low = notebook.body.aabb.lowerBound.clone();
  const high = notebook.body.aabb.upperBound.clone();
  if (!history.opening) {
    // 閉じる向きは、先に板を倒しておき、そのあとで物を置く（物の中へ板を倒した、ありえない姿勢から始めない）
    const pivot = history.leaf === "open" ? COVER_PIVOT : PAGE_PIVOT;
    notebook.physics.poseGroup(history.leaf, pivot, -model(history).from);
    notebook.physics.enableGroup(history.leaf, true);
    settleDesk(sim.world, 2);
    notebook.body.updateAABB();
  }
  const top = notebook.body.aabb.upperBound.z;
  object.body.updateAABB();
  const width = (object.body.aabb.upperBound.x - object.body.aabb.lowerBound.x) / 2;
  const middleY = (low.y + high.y) / 2 + history.v / 10;
  if (history.place === "right") {
    object.body.position.set(
      low.x + 0.25 + width + history.u / 10,
      middleY,
      top + object.half + 0.01,
    );
  } else if (history.place === "left") {
    object.body.position.set(
      low.x - width - 0.05 - history.u / 10,
      middleY,
      object.half + (history.opening ? 0.002 : top + 0.01),
    );
  }
  object.body.velocity.set(0, 0, 0);
  object.body.wakeUp();
  settleDesk(sim.world, 4);
  return { sim, notebook };
}

/** 板の箱を angle に置いたときの、ほかの物との重なりの深さ（重ならなければ 0）。 */
function overlapAt(
  sim: DeskSim,
  notebook: DeskSimItem,
  leaf: Leaf,
  angle: number,
  probe: Narrowphase,
): number {
  const pivot = leaf === "open" ? COVER_PIVOT : PAGE_PIVOT;
  notebook.physics.poseGroup(leaf, pivot, -angle);
  notebook.physics.enableGroup(leaf, true);
  const boards = notebook.physics.attachedShapes(leaf);
  let deepest = 0;
  for (const other of sim.world.bodies) {
    if (other === notebook.body || other.mass === 0) {
      continue;
    }
    const contacts: Array<ContactEquation> = [];
    probe.getContacts([notebook.body], [other], sim.world, contacts, [], [], []);
    for (const contact of contacts) {
      if (!boards.includes(contact.si) && !boards.includes(contact.sj)) {
        continue;
      }
      deepest = Math.max(deepest, depthOf(contact));
    }
  }
  return deepest;
}

/** 接点の重なりの深さ（cannon-es の接点は、bi の点から bj の点へ、法線 ni の向きに測ると負になる）。 */
function depthOf(contact: ContactEquation): number {
  const bi: Body = contact.bi;
  const bj: Body = contact.bj;
  const gap = bj.position.vadd(contact.rj).vsub(bi.position.vadd(contact.ri)).dot(contact.ni);
  return Math.max(0, -gap);
}

function driver(history: LeafHistory, observe: (checkpoint: string, value: unknown) => void): void {
  try {
    const prepared = prepare(history);
    if (prepared instanceof Error) {
      observe("error", prepared.message);
      return;
    }
    const { sim, notebook } = prepared;
    const rule = model(history);
    const pivot = history.leaf === "open" ? COVER_PIVOT : PAGE_PIVOT;
    const limit = notebook.physics.sweepLimit(sim.world, history.leaf, pivot, rule.from, rule.to);
    const probe = new Narrowphase(sim.world);
    const direction = rule.to >= rule.from ? 1 : -1;
    let deepest = 0;
    let deepestAt = rule.from;
    const span = Math.abs(limit - rule.from);
    for (let travelled = 0; travelled <= span + 1e-9; travelled += STEP) {
      const angle = rule.from + direction * Math.min(travelled, span);
      const depth = overlapAt(sim, notebook, history.leaf, angle, probe);
      if (depth > deepest) {
        deepest = depth;
        deepestAt = angle;
      }
    }
    let beyond = -1;
    if (Math.abs(limit - rule.to) >= 1e-6) {
      beyond = Infinity;
      for (let extra = STEP; extra <= 0.5 + 1e-9; extra += STEP) {
        if (overlapAt(sim, notebook, history.leaf, limit + direction * extra, probe) > 0) {
          beyond = extra;
          break;
        }
      }
    }
    const reading: LeafReading = { limit, deepest, deepestAt, beyond };
    observe("sweep", reading);
  } catch (error) {
    observe("error", error instanceof Error ? error.message : String(error));
  }
}

function isReading(value: unknown): value is LeafReading {
  return (
    typeof value === "object" &&
    value !== null &&
    "limit" in value &&
    "deepest" in value &&
    "beyond" in value &&
    "deepestAt" in value
  );
}

function check(
  _history: LeafHistory,
  trace: ReadonlyArray<Observation>,
  expected: LeafRule,
): Verdict {
  const error = trace.find((observation) => observation.checkpoint === "error");
  if (error) {
    return violation("error", `例外が出た: ${String(error.value)}`, L_SWEEP);
  }
  const reading = trace.find((observation) => observation.checkpoint === "sweep")?.value;
  if (!isReading(reading)) {
    return violation("sweep", "回れる角度を測れなかった", L_SWEEP);
  }
  const low = Math.min(expected.from, expected.to);
  const high = Math.max(expected.from, expected.to);
  if (!(reading.limit >= low - 1e-9 && reading.limit <= high + 1e-9)) {
    return violation(
      "sweep",
      `回れる角度 ${reading.limit.toFixed(3)} が、from と to のあいだに無い`,
      L_SWEEP,
      {
        actual: reading.limit,
        expected: { from: expected.from, to: expected.to },
      },
    );
  }
  if (reading.deepest > OVERLAP_LIMIT) {
    return violation(
      "sweep",
      `${reading.deepestAt.toFixed(3)} rad で、板が物と ${(reading.deepest * 150).toFixed(1)} mm 重なった（回れる角度 ${reading.limit.toFixed(3)}）`,
      L_SWEEP,
      { actual: reading.deepest, expected: OVERLAP_LIMIT },
    );
  }
  if (reading.beyond > BEYOND) {
    return violation(
      "sweep",
      `回れる角度 ${reading.limit.toFixed(3)} の ${BEYOND} rad 先でも、板は何にも当たらない（手前で止まりすぎ。当たるのは ${reading.beyond.toFixed(2)} rad 先）`,
      L_SWEEP,
      { actual: reading.limit, expected: expected.to },
    );
  }
  if (expected.mustBlock && Math.abs(reading.limit - expected.from) >= BLOCKED) {
    return violation(
      "sweep",
      `板の上に物が載っているのに、${Math.abs(reading.limit - expected.from).toFixed(3)} rad 回れる`,
      L_SWEEP,
      { actual: reading.limit, expected: expected.from },
    );
  }
  if (expected.mustReach && Math.abs(reading.limit - expected.to) > 1e-6) {
    return violation(
      "sweep",
      `何も置いていないのに、${reading.limit.toFixed(3)} rad で止まる（倒しきる角度は ${expected.to.toFixed(3)}）`,
      L_SWEEP,
      { actual: reading.limit, expected: expected.to },
    );
  }
  return pass;
}

function corruptReading(
  trace: ReadonlyArray<Observation>,
  change: (reading: LeafReading) => LeafReading,
): ReadonlyArray<Observation> {
  return trace.map((observation) =>
    observation.checkpoint === "sweep" && isReading(observation.value)
      ? { checkpoint: "sweep", value: change(observation.value) }
      : observation,
  );
}

oracleProperty({
  id: "desk-leaf/no-pass-through",
  owns: ["src/screens/onboarding/desk/desk-body.ts#sweepLimit"],
  law: {
    statement:
      "表紙かページを開く・閉じる向きに回すとき、sweepLimit が返す角度までのどの角度でも、板はほかの物と 1 mm を超えて重ならず、返す角度が倒しきる角度より手前なら、その 0.06 rad 先では物に当たり、板の上に物が載っていれば開く向きに 0.01 rad も回れず、何も無ければ倒しきれる。",
    authority: AUTHORITY,
    limits:
      "画面のタップの扱いとページの見た目の反りは確かめない。左に倒したページの上に載せた物は置かない。重なりは 0.01 rad 刻みの角度で測る。",
  },
  histories: {
    arbitrary: historyArb,
    states: STATES,
    runs: 12,
    bases: 1,
    fixedSeeds: SEEDS,
    constructed,
  },
  reached: (history) => reachedOf(history),
  model,
  driver,
  check,
  timeout: 120_000,
  calibrations: [
    {
      name: "a 2 mm overlap while turning is rejected",
      law: L_SWEEP,
      history: { constructed: "headphone left of the notebook, cover opened onto it" },
      corrupt: (trace) => corruptReading(trace, (reading) => ({ ...reading, deepest: 0.0134 })),
    },
    {
      name: "a page that turns 0.3 rad under a cassette is rejected",
      law: L_SWEEP,
      history: { constructed: "cassette on the pages, page turned" },
      corrupt: (trace) =>
        corruptReading(trace, (reading) => ({ ...reading, limit: 0.3, beyond: 0.01 })),
    },
    {
      name: "stopping short with nothing in the way is rejected",
      law: L_SWEEP,
      history: { constructed: "nothing in the way, page closed" },
      corrupt: (trace) =>
        corruptReading(trace, (reading) => ({ ...reading, limit: 1.2, beyond: 0 })),
    },
  ],
});
