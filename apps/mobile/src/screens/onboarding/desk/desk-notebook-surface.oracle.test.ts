/**
 * このオラクルは、ノートの上に置いた物が、見えている紙と表紙の面に載ることを守る（埋もれない・浮かない）。
 * 物はノートの当たりの形（desk-colliders.ts の DESK_COLLIDERS.notebook と、desk-body.ts の poseNotebook）の上に止まり、
 * 見た目は notebook-leaves.ts の notebookSurfaceZ（notebook-action.ts のめくりの形）の面にある。この 2 つの差を測る。
 *
 * ```ts
 * poseNotebook(ノート, { 表紙の角度, 左に載ったページの数 })  // 当たりを、表紙とページの様子に合わせる
 * 物をノートの右か左の上に落とし、止まるまで待つ
 * 物の形の点のうち、ノートの上にある点                     // → 見えている面から 2 mm を超えて沈まない
 * その点と見えている面との、いちばん狭いすき間            // → 2 mm を超えない（浮かない）
 * ```
 *
 * 沈むと、メモがページに埋もれ、カードとページの面がちらつく。浮くと、物がページから離れて宙に止まって見える。
 * （Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-22: ノートの上に置いた物は、表紙を開いていても、何枚めくっていても、
 * 見えている紙と表紙の面から、2 mm を超えて沈まず、2 mm を超えて浮かない。）
 *
 * 履歴は、物（CD・メモ・万年筆・カセット）、ノートの様子（閉じている・表紙を開いて 0〜6 枚めくった）、置く側（右・左）、
 * 置く位置のずらし。ノートは机の真ん中寄りに置き、ほかの物は外す。
 * ドライバーは、ノートの当たりを poseNotebook で置き、物を落として止まるまで待ち、物の形の角と辺の上の点を
 * ノートのモデルの座標へ写して、見えている面の高さと比べる。
 *
 * 限り: めくっている途中のページと、表紙が回っている途中は確かめない（止まった様子だけ）。
 * 物の形の点（角と辺の上の点）の高さで測り、面の上の点の間は見ない。
 * ノートからすべり落ちた物は、ノートの上に置いた物ではないので確かめない。
 */
import { oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Box, ConvexPolyhedron, Narrowphase, Vec3 } from "cannon-es";
import type { ContactEquation } from "cannon-es";
import fc from "fast-check";
import { Vector3 } from "three/webgpu";
import { poseNotebook } from "./desk-body.ts";
import { buildDesk, settleDesk } from "./desk-physics-sim.ts";
import type { DeskSim, DeskSimItem } from "./desk-physics-sim.ts";
import { COVER_OPEN_ANGLE, notebookSurfaceZ } from "./notebook-leaves.ts";
import type { NotebookLeaves } from "./notebook-leaves.ts";

const AUTHORITY =
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-22: ノートの上に置いた物は、表紙を開いていても、何枚めくっていても、" +
  "見えている紙と表紙の面から、2 mm を超えて沈まず、2 mm を超えて浮かない; " +
  "apps/mobile/src/screens/onboarding/desk/notebook-leaves.ts の notebookSurfaceZ と、desk-body.ts の poseNotebook。";
const L_REST =
  "S1 ノートの上に置いた物は、見えている紙と表紙の面から、2 mm を超えて沈まず、2 mm を超えて浮かない";

const SEEDS = [20_261_222];
/** 許す沈み・浮き（mm）。 */
const LIMIT_MM = 2;
/** 場面の 1 単位の長さ（mm）。 */
const MM_PER_UNIT = 150;
/** 物の形の辺の上で、角のほかに調べる点（辺の長さに対する割合）。 */
const EDGE_SAMPLES = [0.25, 0.5, 0.75];

type Kind = "cd" | "memo" | "pen" | "cassette";
type RestHistory = {
  kind: Kind;
  /** 表紙を開いているか。 */
  open: boolean;
  /** 左に載せたページの数（閉じていれば 0）。 */
  turned: number;
  side: "right" | "left";
  /** 置く位置のずらし（綴じ目から遠ざかる向きに 0.08、縦に 0.1 単位）。 */
  u: number;
  v: number;
};

const historyArb: fc.Arbitrary<RestHistory> = fc.record({
  kind: fc.constantFrom<Kind>("cd", "memo", "pen", "cassette"),
  open: fc.boolean(),
  turned: fc.integer({ min: 0, max: 6 }),
  side: fc.constantFrom<RestHistory["side"]>("right", "left"),
  u: fc.integer({ min: -2, max: 2 }),
  v: fc.integer({ min: -3, max: 3 }),
});

const STATES = ["closed", "cover-open", "pages-turned", "right", "left"];

/** 閉じたノートの左は机なので、閉じていれば右に置き、めくった数も 0 にする。 */
function normalize(history: RestHistory): RestHistory {
  return history.open ? history : { ...history, turned: 0, side: "right" };
}

function reachedOf(raw: RestHistory): Array<string> {
  const history = normalize(raw);
  return [
    history.open ? (history.turned > 0 ? "pages-turned" : "cover-open") : "closed",
    history.side,
  ];
}

const constructed = [
  {
    name: "memo on the left pages, all six turned",
    enters: ["pages-turned", "left"],
    build: (): RestHistory => ({ kind: "memo", open: true, turned: 6, side: "left", u: 0, v: 0 }),
  },
  {
    name: "cassette on the right pages, cover open",
    enters: ["cover-open", "right"],
    build: (): RestHistory => ({
      kind: "cassette",
      open: true,
      turned: 0,
      side: "right",
      u: 0,
      v: 0,
    }),
  },
  {
    name: "cd on the bare inner cover",
    enters: ["cover-open", "left"],
    build: (): RestHistory => ({ kind: "cd", open: true, turned: 0, side: "left", u: 0, v: 0 }),
  },
  {
    name: "pen on the closed notebook",
    enters: ["closed", "right"],
    build: (): RestHistory => ({ kind: "pen", open: false, turned: 0, side: "right", u: 0, v: 1 }),
  },
];

/** モデル: ノートの様子（当たりを置く値）と、許す沈み・浮き。 */
type RestRule = { leaves: NotebookLeaves; limitMm: number };

function model(raw: RestHistory): RestRule {
  const history = normalize(raw);
  return {
    leaves: {
      coverAngle: history.open ? COVER_OPEN_ANGLE : 0,
      resting: history.turned,
      lifted: history.turned,
    },
    limitMm: LIMIT_MM,
  };
}

type RestReading = {
  /** 物がノートに載っているか（すべり落ちていないか）。 */
  onNotebook: boolean;
  /** 見えている面より下にある点の、いちばん深い沈み（mm。沈んでいなければ 0）。 */
  sinkMm: number;
  /** ノートの上の点と、見えている面との、いちばん狭いすき間（mm。沈んでいれば 0）。 */
  gapMm: number;
  /** ノートの上にあった点の数。 */
  points: number;
};

function itemOf(sim: DeskSim, kind: string): DeskSimItem | null {
  return sim.items.find((item) => item.kind === kind) ?? null;
}

/** ノートの体の座標から、ノートのモデルの座標へ。 */
function toModel(notebook: DeskSimItem, world: Vec3): Vector3 {
  const local = notebook.body.pointToLocalFrame(world);
  return new Vector3(local.x, local.y, local.z)
    .sub(notebook.orient.position)
    .applyQuaternion(notebook.orient.quaternion.clone().invert())
    .divideScalar(notebook.orient.scale.x);
}

/** ノートのモデルの座標から、世界の座標へ。 */
function toWorld(notebook: DeskSimItem, point: Vector3): Vec3 {
  const local = point
    .clone()
    .multiplyScalar(notebook.orient.scale.x)
    .applyQuaternion(notebook.orient.quaternion)
    .add(notebook.orient.position);
  return notebook.body.pointToWorldFrame(new Vec3(local.x, local.y, local.z));
}

/** 体の、当たりの形の角と、辺の上の点（世界の座標）。 */
function shapePointsOf(item: DeskSimItem): Array<Vec3> {
  const { body } = item;
  const points: Array<Vec3> = [];
  body.shapes.forEach((shape, index) => {
    const hull =
      shape instanceof Box
        ? shape.convexPolyhedronRepresentation
        : shape instanceof ConvexPolyhedron
          ? shape
          : null;
    const offset = body.shapeOffsets[index];
    const orientation = body.shapeOrientations[index];
    if (!hull || !offset || !orientation) {
      return;
    }
    const corners = hull.vertices.map((vertex) =>
      body.pointToWorldFrame(orientation.vmult(vertex).vadd(offset)),
    );
    points.push(...corners);
    for (const face of hull.faces) {
      face.forEach((start, k) => {
        const a = corners[start];
        const b = corners[face[(k + 1) % face.length] ?? start];
        if (!a || !b) {
          return;
        }
        for (const t of EDGE_SAMPLES) {
          points.push(a.vadd(b.vsub(a).scale(t)));
        }
      });
    }
  });
  return points;
}

/** 物が、ノートに触れて載っているか（物を少し下げて、形どうしの接点をその場で求める）。 */
function restsOn(sim: DeskSim, notebook: DeskSimItem, object: DeskSimItem): boolean {
  const probe = new Narrowphase(sim.world);
  const contacts: Array<ContactEquation> = [];
  object.body.position.z -= 0.003;
  probe.getContacts([notebook.body], [object.body], sim.world, contacts, [], [], []);
  object.body.position.z += 0.003;
  return contacts.length > 0;
}

function driver(raw: RestHistory, observe: (checkpoint: string, value: unknown) => void): void {
  try {
    const history = normalize(raw);
    const rule = model(history);
    const sim = buildDesk();
    const notebook = itemOf(sim, "notebook");
    const object = itemOf(sim, history.kind);
    if (!notebook || !object) {
      observe("error", "desk item missing");
      return;
    }
    for (const body of sim.world.bodies.slice()) {
      const keep =
        body === notebook.body ||
        body === object.body ||
        (body.mass === 0 && body.collisionFilterGroup === 1);
      if (!keep) {
        sim.world.removeBody(body);
      }
    }
    // 置く物は、ノートを落ち着かせるあいだ、ノートから離しておく（元の場所に残すと、動かしたノートと重なり、ノートが弾かれる）
    object.body.position.set(-0.8, 2, 0.5);
    object.body.aabbNeedsUpdate = true;
    notebook.body.position.set(0.6, -0.2, notebook.body.position.z);
    notebook.body.aabbNeedsUpdate = true;
    poseNotebook(notebook.physics, rule.leaves);
    settleDesk(sim.world, 2);
    // 置く所（ノートのモデルの座標）。右はページの真ん中、左は左に倒した面の真ん中から、綴じ目から遠ざかる向きにずらす
    const x = history.side === "right" ? 0.73 + history.u * 0.08 : -0.72 - history.u * 0.08;
    const y = history.v * 0.1;
    const surface = notebookSurfaceZ(rule.leaves, x, y);
    if (surface === null) {
      observe("error", `置く所 (${x.toFixed(2)}, ${y.toFixed(2)}) がノートの外`);
      return;
    }
    const drop = toWorld(notebook, new Vector3(x, y, surface));
    object.body.position.set(drop.x, drop.y, drop.z + object.half + 0.02);
    object.body.quaternion.set(0, 0, 0, 1);
    object.body.velocity.set(0, 0, 0);
    object.body.angularVelocity.set(0, 0, 0);
    object.body.wakeUp();
    settleDesk(sim.world, 4);

    const scale = notebook.orient.scale.x;
    let sink = 0;
    let gap = Infinity;
    let points = 0;
    for (const point of shapePointsOf(object)) {
      const local = toModel(notebook, point);
      const top = notebookSurfaceZ(rule.leaves, local.x, local.y);
      if (top === null) {
        continue;
      }
      points += 1;
      const above = (local.z - top) * scale * MM_PER_UNIT;
      sink = Math.max(sink, -above);
      gap = Math.min(gap, Math.max(0, above));
    }
    const reading: RestReading = {
      onNotebook: restsOn(sim, notebook, object),
      sinkMm: sink,
      gapMm: Number.isFinite(gap) ? gap : 0,
      points,
    };
    observe("rest", reading);
  } catch (error) {
    observe("error", error instanceof Error ? error.message : String(error));
  }
}

function isReading(value: unknown): value is RestReading {
  return (
    typeof value === "object" &&
    value !== null &&
    "onNotebook" in value &&
    "sinkMm" in value &&
    "gapMm" in value &&
    "points" in value
  );
}

function check(
  _history: RestHistory,
  trace: ReadonlyArray<Observation>,
  expected: RestRule,
): Verdict {
  const error = trace.find((observation) => observation.checkpoint === "error");
  if (error) {
    return violation("error", `例外が出た: ${String(error.value)}`, L_REST);
  }
  const reading = trace.find((observation) => observation.checkpoint === "rest")?.value;
  if (!isReading(reading)) {
    return violation("rest", "物の高さを測れなかった", L_REST);
  }
  // ノートからすべり落ちた物は、ノートの上に置いた物ではない
  if (!reading.onNotebook || reading.points === 0) {
    return pass;
  }
  if (reading.sinkMm > expected.limitMm) {
    return violation(
      "rest",
      `物が、見えている面から ${reading.sinkMm.toFixed(1)} mm 沈んだ（許すのは ${expected.limitMm} mm）`,
      L_REST,
      { actual: reading.sinkMm, expected: expected.limitMm },
    );
  }
  if (reading.sinkMm <= 0 && reading.gapMm > expected.limitMm) {
    return violation(
      "rest",
      `物が、見えている面から ${reading.gapMm.toFixed(1)} mm 浮いた（許すのは ${expected.limitMm} mm）`,
      L_REST,
      { actual: reading.gapMm, expected: expected.limitMm },
    );
  }
  return pass;
}

function corruptReading(
  trace: ReadonlyArray<Observation>,
  change: (reading: RestReading) => RestReading,
): ReadonlyArray<Observation> {
  return trace.map((observation) =>
    observation.checkpoint === "rest" && isReading(observation.value)
      ? { checkpoint: "rest", value: change(observation.value) }
      : observation,
  );
}

oracleProperty({
  id: "desk-notebook/rests-on-surface",
  owns: [
    "src/screens/onboarding/desk/desk-body.ts#poseNotebook",
    "src/screens/onboarding/desk/desk-colliders.ts#DESK_COLLIDERS",
  ],
  law: {
    statement:
      "ノートの上に置いた物は、表紙を開いていても、何枚めくっていても、止まったとき、見えている紙と表紙の面から 2 mm を超えて沈まず、ノートの上にある形の点と面とのいちばん狭いすき間は 2 mm を超えない。",
    authority: AUTHORITY,
    limits:
      "めくっている途中と、表紙が回っている途中は確かめない。物の形の角と辺の上の点の高さで測る。ノートからすべり落ちた物は確かめない。",
  },
  histories: {
    arbitrary: historyArb,
    states: STATES,
    runs: 16,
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
      name: "a memo sunk 3 mm into the pages is rejected",
      law: L_REST,
      history: { constructed: "memo on the left pages, all six turned" },
      corrupt: (trace) =>
        corruptReading(trace, (reading) => ({
          ...reading,
          onNotebook: true,
          points: Math.max(1, reading.points),
          sinkMm: 3,
          gapMm: 0,
        })),
    },
    {
      name: "a cassette floating 3 mm above the pages is rejected",
      law: L_REST,
      history: { constructed: "cassette on the right pages, cover open" },
      corrupt: (trace) =>
        corruptReading(trace, (reading) => ({
          ...reading,
          onNotebook: true,
          points: Math.max(1, reading.points),
          sinkMm: 0,
          gapMm: 3,
        })),
    },
  ],
});
