/**
 * このオラクルは、オンボーディングの机で物を指で運び、離したときの物理の約束を守る。
 * 物どうしと机の面がめり込まないことと、離した物が決まった時間のうちに止まって眠ることを、
 * 画面と同じ手順（desk-physics-sim.ts）で運んだあとの体の形と眠りで確かめる。
 * 持つのは src/screens/onboarding/desk/desk-world.ts と contact-solver.ts。
 *
 * ```ts
 * 運んでいる各コマ        // → どの 2 つの形も、形と机の面も 3 mm（0.02）を超えて重ならない
 * 離して止まったあと      // → 1.5 mm（0.01）を超えて重ならない
 * 離したあと              // → 3 秒以内に、机の上の全部の体が眠る
 * ```
 *
 * 重さが 100 倍違う物を重ねたとき（ノート 350 g をメモカード 3.4 g に載せる）に、どうなるか。
 * 物理エンジンは接点を少しずつ解くので、軽い物を挟むと重い物の重さを支えきれず、軽い物が机へ沈む。
 * 沈んだ分は押し戻されるので、沈めば、いつまでも動き続ける。
 *
 * 決め手は 3 つある。持った物を速さで指へ向かわせる「運び」（hand.ts の Hand）、
 * 下敷きになった軽い物を、上の物の重さに合わせて重いとみなす「接点の解き方」、
 * 触れ合った体のまとまりが止まったら、まとめて眠らせる「眠り」である。
 *
 * 重ならない: どの物を、どこへ、振っても振らなくても、どのフレームの速さで運び、投げても置いても、
 * 運んでいる各コマで、違う体の形どうしと、形と机の面は 0.02（3 mm）を超えて重ならず、
 * 離して止まったあとは 0.01（1.5 mm）を超えて重ならない（
 * Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21: 運んでいる最中 3 mm、止まったあと 1.5 mm）。
 * 破れると、物が別の物や机に沈んで見える。
 * 止まる: どの操作でも、離してから 3 秒以内に机の上の全部の体が眠る（desk-world.ts の DeskWorld、
 * Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21: 3 秒）。破れると、物が震え続け、物理の計算が止まらない。
 *
 * 履歴は 1〜3 回の運びの並びで、運ぶ物、向かう先（ほかの物の上か、机のどこか）、ずらし、振るか、
 * フレームの速さ（20・30・60 fps）、運ぶ時間、投げるか置くかを変える。重い物をメモに載せる運びと、
 * 投げる・振る運びは、組み立てた履歴で毎回通る。ドライバーは各コマと、離して眠るまでのあとで、
 * 形ごとの縦の線（光線）で重なりの深さを測り、眠るまでの時間を記録する。モデルは計画だけから、
 * 各運びに許される深さと時間（法則の数字）を返し、チェックが比べる。
 *
 * 限り: 描画（WebGPU）と、画面の指の扱い（タップ・リセット・キャップ・メモの風）は確かめない。
 * 運びの手順は desk-scene.ts を desk-physics-sim.ts に写したもので、画面の変更はそちらにも写す必要がある。
 * 重なりは各体の外接箱の上の 7 × 7 本の縦の線で測るので、線のあいだの細い重なりは見落としうる。
 */
import { oracleProperty, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import fc from "fast-check";
import {
  buildDesk,
  deepestOverlap,
  endHold,
  holdFrame,
  settleDesk,
  startHold,
} from "./desk-physics-sim.ts";

const AUTHORITY =
  "apps/mobile/src/screens/onboarding/desk/desk-world.ts（DeskWorld）と contact-solver.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-21: 運んでいる最中の重なりは 3 mm（0.02）、止まったあとは 1.5 mm（0.01）まで、離してから 3 秒以内に全部止まる。";

const L_OVERLAP =
  "D1 重ならない: 運んでいる各コマで 0.02、離して止まったあとで 0.01 を超えて、形どうし・形と机が重ならない";
const L_REST = "D2 止まる: 離してから 3 秒以内に、机の上の全部の体が眠る";

const DURING_LIMIT = 0.02;
const REST_LIMIT = 0.01;
const REST_SECONDS = 3;
/** 眠るまで待つ上限。法則の 3 秒より少し長く待ち、超えたかを測る。 */
const WAIT_SECONDS = 3.5;
const SEEDS = [20_261_221];

/** 机の 6 つの物の番号（desk-physics-sim.ts の DESK_KINDS の順: cd, headphone, memo, pen, cassette, notebook）。 */
const MEMO = 2;
const HEADPHONE = 1;
const CASSETTE = 4;
const NOTEBOOK = 5;

type Drag = {
  /** 運ぶ物。 */
  item: number;
  /** 向かう先の物。 */
  toward: number;
  /** 向かう先からのずらし（0.1 単位）。 */
  dx: number;
  dy: number;
  shake: boolean;
  fps: number;
  /** 運ぶ時間（0.1 秒単位）。 */
  tenths: number;
  throwIt: boolean;
};
type DeskHistory = { drags: ReadonlyArray<Drag> };

const dragArb: fc.Arbitrary<Drag> = fc.record({
  item: fc.integer({ min: 0, max: 5 }),
  toward: fc.integer({ min: 0, max: 5 }),
  dx: fc.integer({ min: -4, max: 4 }),
  dy: fc.integer({ min: -4, max: 4 }),
  shake: fc.boolean(),
  fps: fc.constantFrom(20, 30, 60),
  tenths: fc.integer({ min: 4, max: 14 }),
  throwIt: fc.boolean(),
});
const historyArb: fc.Arbitrary<DeskHistory> = fc.record({
  drags: fc.array(dragArb, { minLength: 1, maxLength: 3 }),
});

const STATES = ["heavy-on-memo", "thrown", "shaken", "set-down"];

/** 重い物（ノートかヘッドホン）を、メモの真上へ運んで置く運びがあるか。 */
function putsHeavyOnMemo(drag: Drag): boolean {
  return (
    (drag.item === NOTEBOOK || drag.item === HEADPHONE) &&
    drag.toward === MEMO &&
    Math.abs(drag.dx) <= 1 &&
    Math.abs(drag.dy) <= 1 &&
    !drag.throwIt
  );
}

function reachedOf(history: DeskHistory): Array<string> {
  const states = new Set<string>();
  for (const drag of history.drags) {
    if (putsHeavyOnMemo(drag)) {
      states.add("heavy-on-memo");
    }
    states.add(drag.throwIt ? "thrown" : "set-down");
    if (drag.shake) {
      states.add("shaken");
    }
  }
  return [...states];
}

const plainDrag: Drag = {
  item: CASSETTE,
  toward: NOTEBOOK,
  dx: 0,
  dy: 0,
  shake: false,
  fps: 30,
  tenths: 10,
  throwIt: false,
};

const constructed = [
  {
    name: "cassette set down on the notebook",
    enters: ["set-down"],
    build: (): DeskHistory => ({ drags: [plainDrag] }),
  },
  {
    name: "notebook set down on the memo",
    enters: ["heavy-on-memo", "set-down"],
    build: (): DeskHistory => ({ drags: [{ ...plainDrag, item: NOTEBOOK, toward: MEMO }] }),
  },
  {
    name: "headphone set down on the memo",
    enters: ["heavy-on-memo", "set-down"],
    build: (): DeskHistory => ({ drags: [{ ...plainDrag, item: HEADPHONE, toward: MEMO }] }),
  },
  {
    name: "headphone shaken and thrown",
    enters: ["shaken", "thrown"],
    build: (base: DeskHistory): DeskHistory => ({
      drags: [
        ...base.drags.slice(0, 1),
        {
          ...plainDrag,
          item: HEADPHONE,
          toward: CASSETTE,
          shake: true,
          fps: 60,
          tenths: 12,
          throwIt: true,
        },
      ],
    }),
  },
];

/** 1 回の運びで測ったもの。 */
type DragRecord = {
  index: number;
  duringDepth: number;
  duringPair: string;
  restDepth: number;
  restPair: string;
  settleSeconds: number;
};

/** モデル: 各運びに許される深さと時間。計画だけから決まる（法則の数字）。 */
type Allowed = { drags: number; duringLimit: number; restLimit: number; restSeconds: number };

function model(history: DeskHistory): Allowed {
  return {
    drags: history.drags.length,
    duringLimit: DURING_LIMIT,
    restLimit: REST_LIMIT,
    restSeconds: REST_SECONDS,
  };
}

/**
 * ドライバー: 画面と同じ並びで机を作って落ち着かせ、履歴の運びを順に行う。各コマのあとに重なりを測り、
 * 離したあとは眠るまで（最大 3.5 秒）進めて、その時間と、止まったあとの重なりを測る。
 */
function driver(history: DeskHistory, observe: (checkpoint: string, value: unknown) => void): void {
  try {
    const sim = buildDesk();
    settleDesk(sim.world, 3);
    history.drags.forEach((drag, index) => {
      const item = sim.items[drag.item];
      const goal = sim.items[drag.toward];
      if (!item || !goal) {
        return;
      }
      const start = { x: item.body.position.x, y: item.body.position.y };
      const end = {
        x: goal.body.position.x + drag.dx / 10,
        y: goal.body.position.y + drag.dy / 10,
      };
      const hold = startHold(sim.world, item);
      const frames = Math.max(1, Math.round((drag.tenths / 10) * drag.fps));
      let during = { depth: 0, pair: "" };
      for (let frame = 1; frame <= frames; frame += 1) {
        const u = frame / frames;
        const x = start.x + (end.x - start.x) * u + (drag.shake ? Math.sin(u * 40) * 0.35 : 0);
        const y = start.y + (end.y - start.y) * u + (drag.shake ? Math.cos(u * 33) * 0.25 : 0);
        holdFrame(sim.world, hold, x, y, drag.fps);
        const overlap = deepestOverlap(sim);
        if (overlap.depth > during.depth) {
          during = { depth: overlap.depth, pair: `${overlap.a}/${overlap.b}` };
        }
      }
      endHold(sim.world, hold, drag.throwIt);
      const settleSeconds = settleDesk(sim.world, WAIT_SECONDS);
      const rest = deepestOverlap(sim);
      const record: DragRecord = {
        index,
        duringDepth: during.depth,
        duringPair: during.pair,
        restDepth: rest.depth,
        restPair: `${rest.a}/${rest.b}`,
        settleSeconds,
      };
      observe("drag", record);
    });
  } catch (error) {
    observe("error", error instanceof Error ? error.message : String(error));
  }
}

function isDragRecord(value: unknown): value is DragRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    "duringDepth" in value &&
    "restDepth" in value &&
    "settleSeconds" in value
  );
}

/** trace から読んだ、運びごとの記録と、出た例外の文。 */
type DriverRecords = { records: Array<DragRecord>; error: string | null };

function recordsOf(trace: ReadonlyArray<Observation>): DriverRecords {
  const records: Array<DragRecord> = [];
  let error: string | null = null;
  for (const { checkpoint, value } of trace) {
    if (checkpoint === "error") {
      error = String(value);
    } else if (checkpoint === "drag" && isDragRecord(value)) {
      records.push(value);
    }
  }
  return { records, error };
}

/** 運びの数と、例外が無いことを先に確かめる（どちらの法則も、全部の運びを測れたことが前提）。 */
function checkComplete(
  law: string,
  records: ReadonlyArray<DragRecord>,
  error: string | null,
  expected: Allowed,
): Verdict | null {
  if (error !== null) {
    return violation("error", `運びの途中で例外が出た: ${error}`, law);
  }
  if (records.length !== expected.drags) {
    return violation(
      "drag",
      `測れた運びは ${records.length} 回、計画は ${expected.drags} 回`,
      law,
      {
        actual: records.length,
        expected: expected.drags,
      },
    );
  }
  return null;
}

const mm = (units: number) => (units * 150).toFixed(1);

function checkOverlap(
  _history: DeskHistory,
  trace: ReadonlyArray<Observation>,
  expected: Allowed,
): Verdict {
  const { records, error } = recordsOf(trace);
  const incomplete = checkComplete(L_OVERLAP, records, error, expected);
  if (incomplete) {
    return incomplete;
  }
  for (const record of records) {
    if (!(record.duringDepth <= expected.duringLimit)) {
      return violation(
        "drag",
        `${record.index + 1} 回目の運びの最中に ${record.duringPair} が ${mm(record.duringDepth)} mm 重なった（許すのは ${mm(expected.duringLimit)} mm）`,
        L_OVERLAP,
        { actual: record.duringDepth, expected: expected.duringLimit },
      );
    }
    if (!(record.restDepth <= expected.restLimit)) {
      return violation(
        "drag",
        `${record.index + 1} 回目に離して止まったあと、${record.restPair} が ${mm(record.restDepth)} mm 重なった（許すのは ${mm(expected.restLimit)} mm）`,
        L_OVERLAP,
        { actual: record.restDepth, expected: expected.restLimit },
      );
    }
  }
  return pass;
}

function checkRest(
  _history: DeskHistory,
  trace: ReadonlyArray<Observation>,
  expected: Allowed,
): Verdict {
  const { records, error } = recordsOf(trace);
  const incomplete = checkComplete(L_REST, records, error, expected);
  if (incomplete) {
    return incomplete;
  }
  for (const record of records) {
    if (!(record.settleSeconds <= expected.restSeconds)) {
      return violation(
        "drag",
        `${record.index + 1} 回目に離してから ${record.settleSeconds.toFixed(2)} 秒たっても、全部の体が眠らなかった（許すのは ${expected.restSeconds} 秒）`,
        L_REST,
        { actual: record.settleSeconds, expected: expected.restSeconds },
      );
    }
  }
  return pass;
}

/** 校正: 記録を書き換えた trace。 */
function corruptRecords(
  trace: ReadonlyArray<Observation>,
  change: (record: DragRecord) => DragRecord,
): ReadonlyArray<Observation> {
  return trace.map((observation) =>
    observation.checkpoint === "drag" && isDragRecord(observation.value)
      ? { checkpoint: "drag", value: change(observation.value) }
      : observation,
  );
}

const histories = {
  arbitrary: historyArb,
  states: STATES,
  runs: 6,
  bases: 1,
  fixedSeeds: SEEDS,
  constructed,
};

const OWNS_NOTE =
  "描画・指の扱い・メモの風は確かめない。重なりは各体の外接箱の上の 7 × 7 本の縦の線で測る。運びの手順は desk-physics-sim.ts に写した画面の手順。";

oracleProperty({
  id: "desk-physics/no-overlap",
  owns: [
    "src/screens/onboarding/desk/desk-world.ts",
    "src/screens/onboarding/desk/contact-solver.ts",
  ],
  law: {
    statement:
      "どの 1〜3 回の運び（物・向かう先・ずらし・振るか・20/30/60 fps・時間・投げるか置くか）でも、運んでいる各コマで形どうしと形と机は 0.02（3 mm）を超えて重ならず、離して止まったあとは 0.01（1.5 mm）を超えて重ならない。",
    authority: AUTHORITY,
    limits: OWNS_NOTE,
  },
  histories,
  reached: (history) => reachedOf(history),
  model,
  driver,
  check: checkOverlap,
  timeout: 300_000,
  calibrations: [
    {
      name: "a 2 mm overlap after resting is rejected",
      law: L_OVERLAP,
      history: { constructed: "cassette set down on the notebook" },
      corrupt: (trace) => corruptRecords(trace, (record) => ({ ...record, restDepth: 0.0134 })),
    },
    {
      name: "a 4 mm overlap while carrying is rejected",
      law: L_OVERLAP,
      history: { constructed: "cassette set down on the notebook" },
      corrupt: (trace) => corruptRecords(trace, (record) => ({ ...record, duringDepth: 0.027 })),
    },
  ],
});

oracleProperty({
  id: "desk-physics/comes-to-rest",
  owns: [
    "src/screens/onboarding/desk/desk-world.ts",
    "src/screens/onboarding/desk/contact-solver.ts",
  ],
  law: {
    statement:
      "どの 1〜3 回の運びでも、離してから 3 秒以内に、机の上の全部の体が眠る（物理の計算が止まる）。",
    authority: AUTHORITY,
    limits: `${OWNS_NOTE} 眠るまでは最大 3.5 秒待ち、それを超えた時間は 3.5 秒として記録する。`,
  },
  histories,
  reached: (history) => reachedOf(history),
  model,
  driver,
  check: checkRest,
  timeout: 300_000,
  calibrations: [
    {
      name: "still moving at 3.2 s is rejected",
      law: L_REST,
      history: { constructed: "cassette set down on the notebook" },
      corrupt: (trace) => corruptRecords(trace, (record) => ({ ...record, settleSeconds: 3.2 })),
    },
  ],
});
