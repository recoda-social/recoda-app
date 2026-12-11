/**
 * This oracle owns draft-assist decision logic, System One response normalization
 * and adapter resolution, evaluateDraft timeout/fail-open orchestration, and input
 * validation schemas for Recoda.
 * It owns `src/draft-assist/decide.ts`, `src/draft-assist/adapter.ts`,
 * `src/draft-assist/usecases/evaluate-draft.ts`, and `src/draft-assist/schemas.ts`.
 *
 * ```ts
 * decidePopup(res, thresholds, shallowSingleStrategy)
 *   // 1. objective_critique (>= CHOICE_CONFIDENCE) -> "C_CRITIQUE"
 *   // 2. width >= 2 -> concreteDetail <= DETAIL_SHALLOW ? "E_DEEPEN_GENERAL" : null
 *   // 3. width === 0 && abstract_only (>= ABSTRACT_CONFIDENCE) -> "B_ABSTRACT"
 *   // 4. width === 1 -> concreteDetail >= DETAIL_DEEP ? null
 *   //    : shallow+deepen -> E_DEEPEN_* | else D_* if companion <= ELEMENT_ABSENT else null
 *   // 5. null
 * normalizeSystemOneResponse(raw, fallbackModelVersion) // -> NormalizedDecisionResult | DecisionModelParseError
 * resolveDecisionAdapter({ env, runAi, fetchImpl }) // -> DecisionModelAdapter | DecisionModelConfigError
 * evaluateDraft({ adapter, input, thresholds, shallowSingleStrategy, timeoutMs, now, onLog }) // -> fail-open DraftAssistResponse
 * ```
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import fc from "fast-check";
import { vi } from "vite-plus/test";
import {
  CLEF_FLASH_MODEL_VERSION,
  CLEF_FLASH_WORKERS_AI_MODEL,
  createClefFlashAdapter,
  createSystemOneHttpAdapter,
  normalizeSystemOneResponse,
  PPLX_DECIDER_MODEL_VERSION,
  resolveDecisionAdapter,
} from "../../src/draft-assist/adapter.ts";
import type { DecisionModelAdapter, SystemOnePayload } from "../../src/draft-assist/adapter.ts";
import { decidePopup, DEFAULT_THRESHOLDS } from "../../src/draft-assist/decide.ts";
import { DecisionModelRequestError } from "../../src/draft-assist/errors.ts";
import { DRAFT_ASSIST_QUESTIONS } from "../../src/draft-assist/questions.ts";
import {
  ASSIST_POPUP_IDS,
  EMPTY_HINT_ANGLE_IDS,
  MESSAGE_ANGLES,
} from "../../src/draft-assist/types.ts";
import type {
  AssistPopupId,
  NormalizedDecisionResult,
  ShallowSingleStrategy,
  ToneChoice,
} from "../../src/draft-assist/types.ts";
import { evaluateDraft } from "../../src/draft-assist/usecases/evaluate-draft.ts";
import type { DecisionLogEntry } from "../../src/draft-assist/usecases/evaluate-draft.ts";

const AUTHORITY =
  "apps/api/src/draft-assist/decide.ts; apps/api/src/draft-assist/adapter.ts; " +
  "apps/api/src/draft-assist/usecases/evaluate-draft.ts; apps/api/src/draft-assist/schemas.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: width-0 guard on B_ABSTRACT, silence on width-1 when concreteDetail >= DETAIL_DEEP (0.65), and live-tuned clef-flash thresholds (CHOICE_CONFIDENCE 0.75, ABSTRACT_CONFIDENCE 0.55, ELEMENT_ABSENT 0.35, DETAIL_SHALLOW 0.35).";

const SEEDS = [20_261_208];

type DecisionObs = {
  popupId: AssistPopupId | null;
  subChecks: Record<string, AssistPopupId | null>;
};

function isDecisionObs(value: unknown): value is DecisionObs {
  return typeof value === "object" && value !== null && "popupId" in value && "subChecks" in value;
}

/** The fields of a System One request body that the adapter oracle compares. */
type SeenPayload = {
  model: unknown;
  trackTitle: unknown;
  draftText: unknown;
  questions: unknown;
};

function readSeenPayload(body: string): SeenPayload {
  const parsed: unknown = JSON.parse(body);
  const record = typeof parsed === "object" && parsed !== null ? parsed : {};
  const state = "state" in record && typeof record.state === "object" ? record.state : null;
  return {
    model: "model" in record ? record.model : undefined,
    trackTitle: state && "track_title" in state ? state.track_title : undefined,
    draftText: state && "draft_text" in state ? state.draft_text : undefined,
    questions: "questions" in record ? record.questions : undefined,
  };
}

/** The fields of a default console.log decision line that the evaluate oracle compares. */
type LoggedDecision = { draftSessionId: unknown; latencyMs: unknown };

function readLoggedDecision(line: string): LoggedDecision {
  const parsed: unknown = JSON.parse(line);
  const record = typeof parsed === "object" && parsed !== null ? parsed : {};
  return {
    draftSessionId: "draftSessionId" in record ? record.draftSessionId : undefined,
    latencyMs: "latencyMs" in record ? record.latencyMs : undefined,
  };
}
const L_DECIDE = "D1 decidePopup priority tree, width-0 guard, and width-1 DETAIL_DEEP silence";
const L_NORM = "D2 normalizeSystemOneResponse format precedence, symmetric fallbacks, and clamping";
const L_ADAPTER =
  "D3 createClefFlashAdapter, createSystemOneHttpAdapter, and resolveDecisionAdapter";
const L_EVAL = "D4 evaluateDraft timeout, fail-open, logging, and latency measurement";
const L_SCHEMA = "D5 draftAssistInput and draftAssistEventInput schema validation";

// =====================================================================
// Property 1: decidePopup Decision Tree & Default Thresholds
// =====================================================================

type DecideHist = {
  toneChoice: ToneChoice;
  toneConfidence: number;
  space: number;
  time: number;
  sound: number;
  memory: number;
  emotion: number;
  concreteDetail: number;
  useDefaultArgs: boolean;
  strategy: ShallowSingleStrategy;
  customThresholds: boolean;
};

const PROB_BOUNDARIES = [
  0, 0.05, 0.1, 0.149, 0.15, 0.151, 0.249, 0.25, 0.251, 0.349, 0.35, 0.351, 0.45, 0.5, 0.549, 0.55,
  0.551, 0.649, 0.65, 0.651, 0.749, 0.75, 0.751, 0.85, 0.9, 1,
] as const;

const probArb = fc.constantFrom(...PROB_BOUNDARIES);

const decideArb: fc.Arbitrary<DecideHist> = fc.record({
  toneChoice: fc.constantFrom<ToneChoice>(
    "abstract_only",
    "objective_critique",
    "personal_experience",
    "other",
  ),
  toneConfidence: probArb,
  space: probArb,
  time: probArb,
  sound: probArb,
  memory: probArb,
  emotion: probArb,
  concreteDetail: probArb,
  useDefaultArgs: fc.boolean(),
  strategy: fc.constantFrom<ShallowSingleStrategy>("deepen", "widen"),
  customThresholds: fc.boolean(),
});

const CUSTOM_THRESHOLDS = {
  CHOICE_CONFIDENCE: 0.9,
  ABSTRACT_CONFIDENCE: 0.9,
  ELEMENT_PRESENT: 0.75,
  ELEMENT_ABSENT: 0.15,
  DETAIL_DEEP: 0.85,
  DETAIL_SHALLOW: 0.15,
} satisfies Record<string, number>;

const TUNED_DEFAULT_THRESHOLDS = {
  CHOICE_CONFIDENCE: 0.75,
  ABSTRACT_CONFIDENCE: 0.55,
  ELEMENT_PRESENT: 0.65,
  ELEMENT_ABSENT: 0.35,
  DETAIL_DEEP: 0.65,
  DETAIL_SHALLOW: 0.35,
} as const;

function makeDecisionResult(h: DecideHist): NormalizedDecisionResult {
  return {
    modelVersion: "clef-flash",
    toneType: { choice: h.toneChoice, confidence: h.toneConfidence },
    elements: {
      space: h.space,
      time: h.time,
      sound: h.sound,
      memory: h.memory,
      emotion: h.emotion,
    },
    concreteDetail: h.concreteDetail,
  };
}

function modelDecidePopup(h: DecideHist): AssistPopupId | null {
  const th = h.customThresholds && !h.useDefaultArgs ? CUSTOM_THRESHOLDS : TUNED_DEFAULT_THRESHOLDS;
  const strategy: ShallowSingleStrategy = h.useDefaultArgs ? "deepen" : h.strategy;
  const els = {
    space: h.space,
    time: h.time,
    sound: h.sound,
    memory: h.memory,
    emotion: h.emotion,
  };
  const keys = ["space", "time", "sound", "memory", "emotion"] as const;
  const presentKeys = keys.filter((k) => els[k] >= th.ELEMENT_PRESENT);
  const isShallow = h.concreteDetail <= th.DETAIL_SHALLOW;
  const isDeep = h.concreteDetail >= th.DETAIL_DEEP;

  if (h.toneChoice === "objective_critique" && h.toneConfidence >= th.CHOICE_CONFIDENCE) {
    return "C_CRITIQUE";
  }
  if (presentKeys.length >= 2) {
    return isShallow ? "E_DEEPEN_GENERAL" : null;
  }
  if (
    presentKeys.length === 0 &&
    h.toneChoice === "abstract_only" &&
    h.toneConfidence >= th.ABSTRACT_CONFIDENCE
  ) {
    return "B_ABSTRACT";
  }
  if (presentKeys.length === 1) {
    if (isDeep) {
      return null;
    }
    const only = presentKeys[0];
    if (isShallow && strategy === "deepen") {
      if (only === "space" || only === "time") {
        return "E_DEEPEN_CONTEXT";
      }
      if (only === "sound") {
        return "E_DEEPEN_SOUND";
      }
      if (only === "memory") {
        return "E_DEEPEN_MEMORY";
      }
      if (only === "emotion") {
        return "E_DEEPEN_EMOTION";
      }
    }
    if (only === "emotion" && els.space <= th.ELEMENT_ABSENT && els.time <= th.ELEMENT_ABSENT) {
      return "D_EMOTION_ONLY";
    }
    if ((only === "space" || only === "time") && els.sound <= th.ELEMENT_ABSENT) {
      return "D_CONTEXT_ONLY";
    }
    if (only === "sound" && els.emotion <= th.ELEMENT_ABSENT) {
      return "D_SOUND_ONLY";
    }
    if (only === "memory" && els.emotion <= th.ELEMENT_ABSENT) {
      return "D_MEMORY_ONLY";
    }
  }
  return null;
}

const decideStates = [
  "C_CRITIQUE",
  "E_DEEPEN_GENERAL",
  "B_ABSTRACT",
  "width1_abstract_not_B",
  "width1_deep_silenced",
  "E_DEEPEN_CONTEXT",
  "E_DEEPEN_SOUND",
  "E_DEEPEN_MEMORY",
  "E_DEEPEN_EMOTION",
  "D_CONTEXT_ONLY",
  "D_SOUND_ONLY",
  "D_MEMORY_ONLY",
  "D_EMOTION_ONLY",
  "null_default_or_blocked",
] as const;

oracleProperty({
  id: "draft-assist/decide-popup",
  owns: ["src/draft-assist/decide.ts#decidePopup"],
  law: {
    statement:
      "decidePopup applies priority order (C_CRITIQUE >= CHOICE_CONFIDENCE > width>=2 E_DEEPEN_GENERAL/null > width===0 abstract_only >= ABSTRACT_CONFIDENCE B_ABSTRACT > width===1 silence at concreteDetail >= DETAIL_DEEP else E_DEEPEN_* or D_* > null) using DEFAULT_THRESHOLDS (0.75/0.55/0.65/0.35/0.65/0.35) or caller thresholds.",
    authority: AUTHORITY,
    limits: "Uses discrete probability boundaries matching default and custom thresholds.",
  },
  histories: {
    arbitrary: decideArb,
    states: [...decideStates],
    runs: 120,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "width-1 abstract_only enters width-1 rule instead of B_ABSTRACT",
        enters: ["width1_abstract_not_B", "E_DEEPEN_CONTEXT"],
        build: (): DecideHist => ({
          toneChoice: "abstract_only",
          toneConfidence: 0.9,
          space: 0.65,
          time: 0.1,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.35,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 concreteDetail >= DETAIL_DEEP silences all D_* popups",
        enters: ["width1_deep_silenced"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.9,
          space: 0.1,
          time: 0.1,
          sound: 0.85,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.65,
          useDefaultArgs: true,
          strategy: "widen",
          customThresholds: false,
        }),
      },
      {
        name: "width-0 abstract_only tuned boundary 0.55 triggers B_ABSTRACT",
        enters: ["B_ABSTRACT"],
        build: (): DecideHist => ({
          toneChoice: "abstract_only",
          toneConfidence: 0.55,
          space: 0.649,
          time: 0.649,
          sound: 0.649,
          memory: 0.649,
          emotion: 0.649,
          concreteDetail: 0.15,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "C_CRITIQUE overrides width-2 and DETAIL_DEEP at 0.75",
        enters: ["C_CRITIQUE"],
        build: (): DecideHist => ({
          toneChoice: "objective_critique",
          toneConfidence: 0.75,
          space: 0.85,
          time: 0.85,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.85,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-2 shallow triggers E_DEEPEN_GENERAL at concreteDetail 0.35",
        enters: ["E_DEEPEN_GENERAL"],
        build: (): DecideHist => ({
          toneChoice: "abstract_only",
          toneConfidence: 0.9,
          space: 0.65,
          time: 0.65,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.35,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 shallow default widen vs deepen variants",
        enters: ["E_DEEPEN_SOUND"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.1,
          sound: 0.65,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.35,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 memory shallow triggers E_DEEPEN_MEMORY",
        enters: ["E_DEEPEN_MEMORY"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.1,
          sound: 0.1,
          memory: 0.65,
          emotion: 0.1,
          concreteDetail: 0.35,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 emotion shallow triggers E_DEEPEN_EMOTION",
        enters: ["E_DEEPEN_EMOTION"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.1,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.65,
          concreteDetail: 0.35,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 mid default thresholds D_CONTEXT_ONLY at ELEMENT_ABSENT 0.35",
        enters: ["D_CONTEXT_ONLY"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.65,
          sound: 0.35,
          memory: 0.1,
          emotion: 0.1,
          concreteDetail: 0.649,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 mid default D_SOUND_ONLY at emotion 0.35 and concreteDetail 0.649",
        enters: ["D_SOUND_ONLY"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.1,
          sound: 0.65,
          memory: 0.1,
          emotion: 0.35,
          concreteDetail: 0.649,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 mid default D_MEMORY_ONLY at emotion 0.35",
        enters: ["D_MEMORY_ONLY"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.1,
          time: 0.1,
          sound: 0.1,
          memory: 0.65,
          emotion: 0.35,
          concreteDetail: 0.45,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 mid default D_EMOTION_ONLY at space/time 0.35",
        enters: ["D_EMOTION_ONLY"],
        build: (): DecideHist => ({
          toneChoice: "personal_experience",
          toneConfidence: 0.85,
          space: 0.35,
          time: 0.35,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.65,
          concreteDetail: 0.45,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
      {
        name: "width-1 below default boundaries returns null",
        enters: ["null_default_or_blocked"],
        build: (): DecideHist => ({
          toneChoice: "objective_critique",
          toneConfidence: 0.749,
          space: 0.351,
          time: 0.1,
          sound: 0.1,
          memory: 0.1,
          emotion: 0.65,
          concreteDetail: 0.45,
          useDefaultArgs: true,
          strategy: "deepen",
          customThresholds: false,
        }),
      },
    ],
  },
  reached: (h) => {
    const out = new Set<string>();
    const outPopup = modelDecidePopup(h);
    const th =
      h.customThresholds && !h.useDefaultArgs ? CUSTOM_THRESHOLDS : TUNED_DEFAULT_THRESHOLDS;
    const presentCount = [h.space, h.time, h.sound, h.memory, h.emotion].filter(
      (v) => v >= th.ELEMENT_PRESENT,
    ).length;

    if (outPopup) {
      out.add(outPopup);
    } else {
      out.add("null_default_or_blocked");
    }

    if (
      presentCount === 1 &&
      h.toneChoice === "abstract_only" &&
      h.toneConfidence >= th.ABSTRACT_CONFIDENCE &&
      outPopup !== "B_ABSTRACT"
    ) {
      out.add("width1_abstract_not_B");
    }
    if (
      presentCount === 1 &&
      h.toneChoice !== "objective_critique" &&
      h.concreteDetail >= th.DETAIL_DEEP &&
      outPopup === null
    ) {
      out.add("width1_deep_silenced");
    }
    return [...out];
  },
  model: (h: DecideHist) => ({ popupId: modelDecidePopup(h) }),
  driver: async (h: DecideHist, observe) => {
    try {
      const res = makeDecisionResult(h);
      const popupId = h.useDefaultArgs
        ? decidePopup(res)
        : decidePopup(res, h.customThresholds ? CUSTOM_THRESHOLDS : DEFAULT_THRESHOLDS, h.strategy);

      const checkSub =
        h.useDefaultArgs &&
        h.toneChoice === "abstract_only" &&
        h.space === 0.65 &&
        h.time === 0.65 &&
        h.concreteDetail === 0.35;
      const subChecks: Record<string, AssistPopupId | null> = {};
      if (checkSub) {
        // Explicit sub-boundaries around defaults to distinguish every DEFAULT_THRESHOLDS field mutant
        subChecks.critJustBelow = decidePopup(
          makeDecisionResult({
            ...h,
            space: 0.1,
            time: 0.1,
            toneChoice: "objective_critique",
            toneConfidence: 0.749,
          }),
        );
        subChecks.critExact = decidePopup(
          makeDecisionResult({ ...h, toneChoice: "objective_critique", toneConfidence: 0.75 }),
        );
        subChecks.absJustBelow = decidePopup(
          makeDecisionResult({
            ...h,
            space: 0.1,
            time: 0.1,
            sound: 0.1,
            memory: 0.1,
            emotion: 0.1,
            toneConfidence: 0.549,
          }),
        );
        subChecks.elemJustBelow = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.649,
            time: 0.1,
            concreteDetail: 0.2,
          }),
        );
        subChecks.wideJustAboveShallow = decidePopup(
          makeDecisionResult({ ...h, space: 0.65, time: 0.65, concreteDetail: 0.351 }),
        );
        subChecks.ctxBlockedSound = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.65,
            time: 0.1,
            sound: 0.351,
            concreteDetail: 0.5,
          }),
        );
        subChecks.ctxBlockedTime = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.65,
            sound: 0.351,
            concreteDetail: 0.5,
          }),
        );
        subChecks.sndBlockedEmotion = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.1,
            sound: 0.65,
            emotion: 0.351,
            concreteDetail: 0.5,
          }),
        );
        subChecks.memBlockedEmotion = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.1,
            memory: 0.65,
            emotion: 0.351,
            concreteDetail: 0.5,
          }),
        );
        subChecks.emoBlockedSpace = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.351,
            time: 0.1,
            emotion: 0.65,
            concreteDetail: 0.5,
          }),
        );
        subChecks.emoBlockedTime = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.351,
            emotion: 0.65,
            concreteDetail: 0.5,
          }),
        );
        subChecks.ctxMidExact = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.65,
            time: 0.1,
            sound: 0.35,
            concreteDetail: 0.5,
          }),
        );
        subChecks.widenSpace = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.65,
            time: 0.1,
            sound: 0.1,
            concreteDetail: 0.2,
          }),
          DEFAULT_THRESHOLDS,
          "widen",
        );
        subChecks.widenSound = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.1,
            sound: 0.65,
            emotion: 0.1,
            concreteDetail: 0.2,
          }),
          DEFAULT_THRESHOLDS,
          "widen",
        );
        subChecks.customAbsPass = decidePopup(
          makeDecisionResult({
            ...h,
            space: 0.1,
            time: 0.1,
            toneChoice: "abstract_only",
            toneConfidence: 0.9,
          }),
          CUSTOM_THRESHOLDS,
          "deepen",
        );
        subChecks.customAbsFail = decidePopup(
          makeDecisionResult({
            ...h,
            space: 0.1,
            time: 0.1,
            toneChoice: "abstract_only",
            toneConfidence: 0.89,
          }),
          CUSTOM_THRESHOLDS,
          "deepen",
        );
        subChecks.customDeepAllow = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.1,
            sound: 0.8,
            emotion: 0.1,
            concreteDetail: 0.84,
          }),
          CUSTOM_THRESHOLDS,
          "deepen",
        );
        subChecks.customDeepSilence = decidePopup(
          makeDecisionResult({
            ...h,
            toneChoice: "personal_experience",
            space: 0.1,
            time: 0.1,
            sound: 0.8,
            emotion: 0.1,
            concreteDetail: 0.85,
          }),
          CUSTOM_THRESHOLDS,
          "deepen",
        );
      }

      observe("decision", { popupId, subChecks });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_DECIDE);
    }
    const obs = trace.find((o) => o.checkpoint === "decision")?.value;
    if (!isDecisionObs(obs)) {
      return violation("decision", "missing decision observation", L_DECIDE);
    }
    const mainDiff = differs("decision", L_DECIDE, obs.popupId, owed.popupId);
    if (mainDiff) {
      return mainDiff;
    }
    if (
      h.useDefaultArgs &&
      h.toneChoice === "abstract_only" &&
      h.space === 0.65 &&
      h.time === 0.65 &&
      h.concreteDetail === 0.35
    ) {
      const subDiff = differs("decision.subChecks", L_DECIDE, obs.subChecks, {
        critJustBelow: null,
        critExact: "C_CRITIQUE",
        absJustBelow: null,
        elemJustBelow: null,
        wideJustAboveShallow: null,
        ctxBlockedSound: null,
        ctxBlockedTime: null,
        sndBlockedEmotion: null,
        memBlockedEmotion: null,
        emoBlockedSpace: null,
        emoBlockedTime: null,
        ctxMidExact: "D_CONTEXT_ONLY",
        widenSpace: "D_CONTEXT_ONLY",
        widenSound: "D_SOUND_ONLY",
        customAbsPass: "B_ABSTRACT",
        customAbsFail: null,
        customDeepAllow: "D_SOUND_ONLY",
        customDeepSilence: null,
      });
      if (subDiff) {
        return subDiff;
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "width-1 abstract_only wrongly returns B_ABSTRACT",
      law: L_DECIDE,
      history: { constructed: "width-1 abstract_only enters width-1 rule instead of B_ABSTRACT" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "decision"
            ? { checkpoint: "decision", value: { popupId: "B_ABSTRACT", subChecks: {} } }
            : o,
        ),
    },
    {
      name: "width-1 concreteDetail >= DETAIL_DEEP wrongly emits D_SOUND_ONLY",
      law: L_DECIDE,
      history: { constructed: "width-1 concreteDetail >= DETAIL_DEEP silences all D_* popups" },
      corrupt: () => [
        { checkpoint: "decision", value: { popupId: "D_SOUND_ONLY", subChecks: {} } },
      ],
    },
  ],
});

// =====================================================================
// Property 2: normalizeSystemOneResponse
// =====================================================================

type NormCaseId =
  | "nonRecordNull"
  | "nonRecordArray"
  | "nonRecordPrimitive"
  | "missingAnswers"
  | "rootResultsAlias"
  | "nestedResultAnswersAndModel"
  | "answersBeatsResultsAndBlankModel"
  | "nestedResultBlankModel"
  | "probsMapClampAndTie"
  | "probsAllNegativeFallback"
  | "directFallbacksChoiceValLabel"
  | "directToneInvalidFails"
  | "noulAllKeyFallbacksAndProbs"
  | "noulProbsYesAndNaNFallback"
  | "noulProbsTrueZero"
  | "toneNonRecordNull"
  | "resultsBeatsNestedResultModel"
  | "missingSpace"
  | "missingTime"
  | "missingSound"
  | "missingMemory"
  | "missingEmotion"
  | "missingConcrete";

const baseValidAnswers = () => ({
  tone_type: { choice: "personal_experience", confidence: 0.85 },
  has_space: { noul: 0.1 },
  has_time: { noul: 0.2 },
  has_sound: { noul: 0.3 },
  has_memory: { noul: 0.4 },
  has_emotion_or_action: { noul: 0.5 },
  has_concrete_detail: { noul: 0.6 },
});

const NORM_CASES: ReadonlyArray<NormCaseId> = [
  "nonRecordNull",
  "nonRecordArray",
  "nonRecordPrimitive",
  "missingAnswers",
  "rootResultsAlias",
  "nestedResultAnswersAndModel",
  "answersBeatsResultsAndBlankModel",
  "nestedResultBlankModel",
  "probsMapClampAndTie",
  "probsAllNegativeFallback",
  "directFallbacksChoiceValLabel",
  "directToneInvalidFails",
  "noulAllKeyFallbacksAndProbs",
  "noulProbsYesAndNaNFallback",
  "noulProbsTrueZero",
  "toneNonRecordNull",
  "resultsBeatsNestedResultModel",
  "missingSpace",
  "missingTime",
  "missingSound",
  "missingMemory",
  "missingEmotion",
  "missingConcrete",
];

oracleProperty({
  id: "draft-assist/normalize-response",
  owns: ["src/draft-assist/adapter.ts#normalizeSystemOneResponse"],
  law: {
    statement:
      "normalizeSystemOneResponse accepts answers/results/result.answers containers, resolves model version with trim+fallback, symmetrically picks valid tone choices and finite probabilities clamped to [0, 1], and returns DecisionModelParseError for invalid roots, tone_type, or missing/non-finite noul fields.",
    authority: AUTHORITY,
    limits:
      "Enumerates response formats, fallback key combinations, tie-breaks, and every missing field.",
  },
  histories: {
    enumerated: NORM_CASES.map((id) => ({ id })),
    states: [...NORM_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: NormCaseId }) => {
    switch (h.id) {
      case "nonRecordNull":
      case "nonRecordArray":
      case "nonRecordPrimitive":
      case "missingAnswers":
      case "probsAllNegativeFallback":
      case "directToneInvalidFails":
      case "toneNonRecordNull":
      case "missingSpace":
      case "missingTime":
      case "missingSound":
      case "missingMemory":
      case "missingEmotion":
      case "missingConcrete":
        return { kind: "error", name: "DecisionModelParseError", hasDetail: true };
      case "rootResultsAlias":
        return {
          kind: "ok",
          modelVersion: "res-v1",
          choice: "personal_experience",
          confidence: 0.85,
          elements: { space: 0.1, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "nestedResultAnswersAndModel":
        return {
          kind: "ok",
          modelVersion: "cf-inner",
          choice: "personal_experience",
          confidence: 0.85,
          elements: { space: 0.1, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "answersBeatsResultsAndBlankModel":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "abstract_only",
          confidence: 0.9,
          elements: { space: 0.1, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "resultsBeatsNestedResultModel":
      case "nestedResultBlankModel":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "personal_experience",
          confidence: 0.85,
          elements: { space: 0.1, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "probsMapClampAndTie":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "abstract_only",
          confidence: 1,
          elements: { space: 1, time: 0, sound: 0, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "directFallbacksChoiceValLabel":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "objective_critique",
          confidence: 0,
          elements: { space: 0.7, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 1,
        };
      case "noulAllKeyFallbacksAndProbs":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "other",
          confidence: 0.42,
          elements: { space: 0.11, time: 0.22, sound: 0.33, memory: 0.44, emotion: 0.55 },
          concreteDetail: 0.66,
        };
      case "noulProbsYesAndNaNFallback":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "personal_experience",
          confidence: 0.85,
          elements: { space: 0.8, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
      case "noulProbsTrueZero":
        return {
          kind: "ok",
          modelVersion: "fallback-v",
          choice: "abstract_only",
          confidence: 0,
          elements: { space: 0, time: 0.2, sound: 0.3, memory: 0.4, emotion: 0.5 },
          concreteDetail: 0.6,
        };
    }
  },
  driver: async (h: { id: NormCaseId }, observe) => {
    try {
      const inputs = {
        nonRecordNull: null,
        nonRecordArray: Object.assign([], { answers: baseValidAnswers() }),
        nonRecordPrimitive: "bad",
        missingAnswers: { model: "x", result: null },
        rootResultsAlias: { model: "  res-v1  ", results: baseValidAnswers() },
        nestedResultAnswersAndModel: {
          result: { model: " cf-inner ", answers: baseValidAnswers() },
        },
        answersBeatsResultsAndBlankModel: {
          model: "   ",
          result: { model: "ignored-outer-answers" },
          answers: {
            ...baseValidAnswers(),
            tone_type: { choice: "abstract_only", confidence: 0.9 },
          },
          results: { ...baseValidAnswers(), tone_type: { choice: "other", confidence: 0.1 } },
        },
        nestedResultBlankModel: {
          model: "",
          result: { model: "   ", answers: baseValidAnswers() },
        },
        resultsBeatsNestedResultModel: {
          results: baseValidAnswers(),
          result: { model: "ignored-outer-results", answers: baseValidAnswers() },
        },
        probsMapClampAndTie: {
          answers: {
            ...baseValidAnswers(),
            tone_type: {
              probabilities: {
                abstract_only: 1.5,
                objective_critique: 1.5,
                personal_experience: Number.POSITIVE_INFINITY,
                other: "2.5",
              },
            },
            has_space: 2.5,
            has_time: -0.4,
            has_sound: { probabilities: { true: -0.5, yes: 0.9 } },
          },
        },
        probsAllNegativeFallback: {
          answers: {
            ...baseValidAnswers(),
            tone_type: { probabilities: { abstract_only: -0.2, other: -0.1 }, confidence: 0.5 },
          },
        },
        directFallbacksChoiceValLabel: {
          answers: {
            ...baseValidAnswers(),
            tone_type: {
              choice: "bogus",
              value: "objective_critique",
              confidence: Number.NaN,
              probability: -0.3,
            },
            has_space: { noul: Number.NaN, probability: 0.7 },
            has_concrete_detail: { noul: "str", value: 1.8 },
          },
        },
        directToneInvalidFails: {
          answers: {
            ...baseValidAnswers(),
            tone_type: { label: "other", confidence: Number.POSITIVE_INFINITY },
          },
        },
        toneNonRecordNull: {
          answers: {
            ...baseValidAnswers(),
            tone_type: null,
          },
        },
        noulAllKeyFallbacksAndProbs: {
          answers: {
            tone_type: { label: "other", probability: 0.42 },
            has_space: { probability: 0.11 },
            has_time: { true: 0.22 },
            has_sound: { yes: 0.33 },
            has_memory: { value: 0.44 },
            has_emotion_or_action: { probabilities: { true: 0.55 } },
            has_concrete_detail: { probabilities: { yes: 0.66 } },
          },
        },
        noulProbsYesAndNaNFallback: {
          answers: {
            ...baseValidAnswers(),
            has_space: { probabilities: { true: Number.NaN, yes: 0.8 } },
          },
        },
        noulProbsTrueZero: {
          answers: {
            ...baseValidAnswers(),
            tone_type: { probabilities: { abstract_only: 0, other: -1 } },
            has_space: { probabilities: { true: 0, yes: 0.9 } },
          },
        },
        missingSpace: { answers: { ...baseValidAnswers(), has_space: Number.POSITIVE_INFINITY } },
        missingTime: { answers: { ...baseValidAnswers(), has_time: [] } },
        missingSound: { answers: { ...baseValidAnswers(), has_sound: {} } },
        missingMemory: { answers: { ...baseValidAnswers(), has_memory: null } },
        missingEmotion: {
          answers: { ...baseValidAnswers(), has_emotion_or_action: { probabilities: {} } },
        },
        missingConcrete: { answers: { ...baseValidAnswers(), has_concrete_detail: undefined } },
      };

      const res = normalizeSystemOneResponse(inputs[h.id], "fallback-v");
      if (res instanceof Error) {
        observe("norm", {
          kind: "error",
          name: res.name,
          hasDetail: typeof res.detail === "string" && res.detail.length > 0,
        });
      } else {
        observe("norm", {
          kind: "ok",
          modelVersion: res.modelVersion,
          choice: res.toneType.choice,
          confidence: res.toneType.confidence,
          elements: res.elements,
          concreteDetail: res.concreteDetail,
        });
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_NORM);
    }
    const obs = trace.find((o) => o.checkpoint === "norm")?.value;
    if (!obs) {
      return violation("norm", "missing norm observation", L_NORM);
    }
    return differs("norm", L_NORM, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 3: Adapters & resolveDecisionAdapter
// =====================================================================

type AdapterCaseId =
  | "clefDefaultResolve"
  | "clefCustomEnvModel"
  | "clefCustomModelAndVersion"
  | "clefMissingRunAiError"
  | "clefRunAiReject"
  | "pplxUpperTrimAndAuth"
  | "pplxVersionAliasAndBlankAuth"
  | "pplxMissingUrl"
  | "pplxOmittedUrl"
  | "unknownProvider"
  | "httpNonOk503"
  | "httpFetchReject"
  | "httpBadJson";

const ADAPTER_CASES: ReadonlyArray<AdapterCaseId> = [
  "clefDefaultResolve",
  "clefCustomEnvModel",
  "clefCustomModelAndVersion",
  "clefMissingRunAiError",
  "clefRunAiReject",
  "pplxUpperTrimAndAuth",
  "pplxVersionAliasAndBlankAuth",
  "pplxMissingUrl",
  "pplxOmittedUrl",
  "unknownProvider",
  "httpNonOk503",
  "httpFetchReject",
  "httpBadJson",
];

oracleProperty({
  id: "draft-assist/adapters-and-resolve",
  owns: [
    "src/draft-assist/adapter.ts#createClefFlashAdapter",
    "src/draft-assist/adapter.ts#createSystemOneHttpAdapter",
    "src/draft-assist/adapter.ts#resolveDecisionAdapter",
  ],
  law: {
    statement:
      "resolveDecisionAdapter normalizes providers (defaulting to clef-flash), validates required config into DecisionModelConfigError, creates Workers AI / HTTP adapters forwarding System One payloads and AbortSignal, and converts transport or JSON faults into DecisionModelRequestError / DecisionModelParseError.",
    authority: AUTHORITY,
    limits: "Uses stubbed runAi and fetchImpl functions.",
  },
  histories: {
    enumerated: ADAPTER_CASES.map((id) => ({ id })),
    states: [...ADAPTER_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: AdapterCaseId }) => {
    switch (h.id) {
      case "clefDefaultResolve":
        return {
          resolved: "adapter",
          modelVersion: CLEF_FLASH_MODEL_VERSION,
          capturedModel: CLEF_FLASH_WORKERS_AI_MODEL,
          evalKind: "ok",
          evalModelVersion: CLEF_FLASH_MODEL_VERSION,
          payloadMatches: true,
        };
      case "clefCustomEnvModel":
        return {
          resolved: "adapter",
          modelVersion: CLEF_FLASH_MODEL_VERSION,
          capturedModel: "@cf/env/clef",
          evalKind: "ok",
          evalModelVersion: CLEF_FLASH_MODEL_VERSION,
          payloadMatches: true,
        };
      case "clefCustomModelAndVersion":
        return {
          resolved: "adapter",
          modelVersion: "custom-ver",
          capturedModel: "@cf/custom/model",
          evalKind: "ok",
          evalModelVersion: "custom-ver",
          payloadMatches: true,
        };
      case "clefMissingRunAiError":
        return { resolved: "error", name: "DecisionModelConfigError", detailNonEmpty: true };
      case "clefRunAiReject":
        return {
          resolved: "adapter",
          modelVersion: CLEF_FLASH_MODEL_VERSION,
          evalKind: "error",
          errName: "DecisionModelRequestError",
          causeIsBoom: true,
        };
      case "pplxUpperTrimAndAuth":
        return {
          resolved: "adapter",
          modelVersion: "custom-pplx",
          evalKind: "ok",
          evalModelVersion: "custom-pplx",
          method: "POST",
          endpoint: "https://api.example.test/v1",
          contentType: "application/json",
          authHeader: "Bearer secret-tok",
          hasSignal: true,
          payloadMatches: true,
        };
      case "pplxVersionAliasAndBlankAuth":
        return {
          resolved: "adapter",
          modelVersion: PPLX_DECIDER_MODEL_VERSION,
          evalKind: "ok",
          evalModelVersion: PPLX_DECIDER_MODEL_VERSION,
          method: "POST",
          endpoint: "https://api.example.test/v2",
          contentType: "application/json",
          authHeader: null,
          hasSignal: false,
          payloadMatches: true,
        };
      case "pplxMissingUrl":
      case "pplxOmittedUrl":
        return {
          resolved: "error",
          name: "DecisionModelConfigError",
          detailIncludes: "DRAFT_ASSIST_API_URL",
        };
      case "unknownProvider":
        return {
          resolved: "error",
          name: "DecisionModelConfigError",
          detailIncludes: "weird-prov",
        };
      case "httpNonOk503":
        return {
          resolved: "adapter",
          evalKind: "error",
          errName: "DecisionModelRequestError",
          causeMsgIncludes: "503",
        };
      case "httpFetchReject":
        return {
          resolved: "adapter",
          evalKind: "error",
          errName: "DecisionModelRequestError",
          causeIsBoom: true,
        };
      case "httpBadJson":
        return {
          resolved: "adapter",
          evalKind: "error",
          errName: "DecisionModelParseError",
          hasSyntaxCause: true,
          detailIsJsonErr: true,
        };
    }
  },
  driver: async (h: { id: AdapterCaseId }, observe) => {
    try {
      const boom = new Error("transport boom");
      const validRaw = {
        answers: {
          tone_type: { choice: "abstract_only", confidence: 0.9 },
          has_space: 0.1,
          has_time: 0.1,
          has_sound: 0.1,
          has_memory: 0.1,
          has_emotion_or_action: 0.1,
          has_concrete_detail: 0.1,
        },
      };

      if (
        h.id === "clefDefaultResolve" ||
        h.id === "clefCustomEnvModel" ||
        h.id === "clefCustomModelAndVersion"
      ) {
        let capturedModel = "";
        let capturedPayload: SystemOnePayload | undefined;
        const adapter: DecisionModelAdapter | Error =
          h.id === "clefDefaultResolve"
            ? resolveDecisionAdapter({
                env: {},
                runAi: async (m, p) => {
                  capturedModel = m;
                  capturedPayload = p;
                  return validRaw;
                },
              })
            : h.id === "clefCustomEnvModel"
              ? resolveDecisionAdapter({
                  env: { DRAFT_ASSIST_MODEL: "  @cf/env/clef  " },
                  runAi: async (m, p) => {
                    capturedModel = m;
                    capturedPayload = p;
                    return validRaw;
                  },
                })
              : createClefFlashAdapter({
                  modelId: "@cf/custom/model",
                  modelVersion: "custom-ver",
                  runAi: async (m, p) => {
                    capturedModel = m;
                    capturedPayload = p;
                    return validRaw;
                  },
                });
        if (adapter instanceof Error) {
          observe("adapter", { resolved: "error", name: adapter.name });
          return;
        }
        const res = await adapter.evaluate({ trackTitle: "Track", draftText: "Draft" });
        const payloadMatches =
          capturedPayload?.model === adapter.modelVersion &&
          capturedPayload?.state.track_title === "Track" &&
          capturedPayload?.state.draft_text === "Draft" &&
          capturedPayload?.questions === DRAFT_ASSIST_QUESTIONS;
        observe("adapter", {
          resolved: "adapter",
          modelVersion: adapter.modelVersion,
          capturedModel,
          evalKind: res instanceof Error ? "error" : "ok",
          evalModelVersion: res instanceof Error ? null : res.modelVersion,
          payloadMatches,
        });
        return;
      }

      if (
        h.id === "clefMissingRunAiError" ||
        h.id === "pplxMissingUrl" ||
        h.id === "pplxOmittedUrl" ||
        h.id === "unknownProvider"
      ) {
        const env: Record<string, string | undefined> =
          h.id === "clefMissingRunAiError"
            ? { DRAFT_ASSIST_PROVIDER: `  ${CLEF_FLASH_WORKERS_AI_MODEL}  ` }
            : h.id === "pplxMissingUrl"
              ? { DRAFT_ASSIST_PROVIDER: "pplx-decider", DRAFT_ASSIST_API_URL: "   " }
              : h.id === "pplxOmittedUrl"
                ? { DRAFT_ASSIST_PROVIDER: "pplx-decider" }
                : { DRAFT_ASSIST_PROVIDER: " weird-prov " };
        const res = resolveDecisionAdapter({ env });
        if (res instanceof Error) {
          const detailText = typeof res.detail === "string" ? res.detail : "";
          if (h.id === "clefMissingRunAiError") {
            observe("adapter", {
              resolved: "error",
              name: res.name,
              detailNonEmpty: detailText.length > 0,
            });
          } else if (h.id === "pplxMissingUrl" || h.id === "pplxOmittedUrl") {
            observe("adapter", {
              resolved: "error",
              name: res.name,
              detailIncludes: detailText.includes("DRAFT_ASSIST_API_URL")
                ? "DRAFT_ASSIST_API_URL"
                : "",
            });
          } else {
            observe("adapter", {
              resolved: "error",
              name: res.name,
              detailIncludes: detailText.includes("weird-prov") ? "weird-prov" : "",
            });
          }
        } else {
          observe("adapter", { resolved: "adapter" });
        }
        return;
      }

      if (h.id === "clefRunAiReject") {
        const adapter = createClefFlashAdapter({
          runAi: async () => {
            throw boom;
          },
        });
        const res = await adapter.evaluate({ trackTitle: "T", draftText: "D" });
        observe("adapter", {
          resolved: "adapter",
          modelVersion: adapter.modelVersion,
          evalKind: res instanceof Error ? "error" : "ok",
          errName: res instanceof Error ? res.name : null,
          causeIsBoom: res instanceof Error ? res.cause === boom : false,
        });
        return;
      }

      if (h.id === "pplxUpperTrimAndAuth" || h.id === "pplxVersionAliasAndBlankAuth") {
        let seenEndpoint = "";
        let seenInit: RequestInit | undefined;
        const controller = new AbortController();
        const adapter = resolveDecisionAdapter({
          env:
            h.id === "pplxUpperTrimAndAuth"
              ? {
                  DRAFT_ASSIST_PROVIDER: "  PPLX-DECIDER  ",
                  DRAFT_ASSIST_API_URL: "  https://api.example.test/v1  ",
                  DRAFT_ASSIST_MODEL: " custom-pplx ",
                  DRAFT_ASSIST_API_KEY: " secret-tok ",
                }
              : {
                  DRAFT_ASSIST_PROVIDER: PPLX_DECIDER_MODEL_VERSION,
                  DRAFT_ASSIST_API_URL: "https://api.example.test/v2",
                },
          fetchImpl: async (input: string | URL | Request, init?: RequestInit) => {
            seenEndpoint = String(input);
            seenInit = init;
            return Response.json(validRaw);
          },
        });
        if (adapter instanceof Error) {
          observe("adapter", { resolved: "error", name: adapter.name });
          return;
        }
        const res = await adapter.evaluate({
          trackTitle: "Track",
          draftText: "Draft",
          signal: h.id === "pplxUpperTrimAndAuth" ? controller.signal : undefined,
        });
        const headers = new Headers(seenInit?.headers);
        const parsedBody = readSeenPayload(String(seenInit?.body ?? "{}"));
        const payloadMatches =
          parsedBody.model === adapter.modelVersion &&
          parsedBody.trackTitle === "Track" &&
          parsedBody.draftText === "Draft" &&
          JSON.stringify(parsedBody.questions) === JSON.stringify(DRAFT_ASSIST_QUESTIONS);
        observe("adapter", {
          resolved: "adapter",
          modelVersion: adapter.modelVersion,
          evalKind: res instanceof Error ? "error" : "ok",
          evalModelVersion: res instanceof Error ? null : res.modelVersion,
          method: seenInit?.method ?? null,
          endpoint: seenEndpoint,
          contentType: headers.get("Content-Type"),
          authHeader: headers.get("Authorization"),
          hasSignal: seenInit?.signal === controller.signal,
          payloadMatches,
        });
        return;
      }

      // httpNonOk503 / httpFetchReject / httpBadJson
      const adapter = createSystemOneHttpAdapter({
        endpoint: "https://api.example.test/err",
        modelVersion: "m1",
        fetchImpl: async () => {
          if (h.id === "httpFetchReject") {
            throw boom;
          }
          if (h.id === "httpNonOk503") {
            return new Response("fail", { status: 503 });
          }
          return new Response("{bad json", { status: 200 });
        },
      });
      const res = await adapter.evaluate({ trackTitle: "T", draftText: "D" });
      if (!(res instanceof Error)) {
        observe("adapter", { resolved: "adapter", evalKind: "ok" });
        return;
      }
      if (h.id === "httpNonOk503") {
        observe("adapter", {
          resolved: "adapter",
          evalKind: "error",
          errName: res.name,
          causeMsgIncludes:
            res.cause instanceof Error && res.cause.message.includes("503") ? "503" : "",
        });
      } else if (h.id === "httpFetchReject") {
        observe("adapter", {
          resolved: "adapter",
          evalKind: "error",
          errName: res.name,
          causeIsBoom: res.cause === boom,
        });
      } else {
        observe("adapter", {
          resolved: "adapter",
          evalKind: "error",
          errName: res.name,
          hasSyntaxCause: res.cause instanceof SyntaxError,
          detailIsJsonErr: "detail" in res && String(res.detail) === "JSON の解析に失敗",
        });
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_ADAPTER);
    }
    const obs = trace.find((o) => o.checkpoint === "adapter")?.value;
    if (!obs) {
      return violation("adapter", "missing adapter observation", L_ADAPTER);
    }
    return differs("adapter", L_ADAPTER, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 4: evaluateDraft Orchestration
// =====================================================================

type EvalCaseId =
  | "successOnLog"
  | "successDefaultLogAndTimeout"
  | "backwardsAndRoundedClock"
  | "customThresholdsOnly"
  | "customShallowStrategyOnly"
  | "timeoutAbortsSignalFailOpen"
  | "adapterErrorFailOpen";

const EVAL_CASES: ReadonlyArray<EvalCaseId> = [
  "successOnLog",
  "successDefaultLogAndTimeout",
  "backwardsAndRoundedClock",
  "customThresholdsOnly",
  "customShallowStrategyOnly",
  "timeoutAbortsSignalFailOpen",
  "adapterErrorFailOpen",
];

oracleProperty({
  id: "draft-assist/evaluate-draft",
  owns: ["src/draft-assist/usecases/evaluate-draft.ts#evaluateDraft"],
  law: {
    statement:
      "evaluateDraft enforces aborting timeout (default 1200ms) and fails open with { popupId: null, modelVersion: adapter.modelVersion } on timeout or adapter error after logging a warning, while on success it returns { popupId, modelVersion: result.modelVersion } and emits DecisionLogEntry with non-negative rounded latencyMs.",
    authority: AUTHORITY,
    limits: "Uses stubbed adapter, now clock, and console spies.",
  },
  histories: {
    enumerated: EVAL_CASES.map((id) => ({ id })),
    states: [...EVAL_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: EvalCaseId }) => {
    switch (h.id) {
      case "successOnLog":
        return {
          response: { popupId: "C_CRITIQUE", modelVersion: "resp-v2" },
          onLogEvent: "draft_assist_decision",
          onLogSession: "sess-1",
          onLogModel: "resp-v2",
          onLogLatency: 13,
          onLogPopup: "C_CRITIQUE",
          onLogTone: { choice: "objective_critique", confidence: 0.9 },
          onLogElements: { space: 0.1, time: 0.1, sound: 0.1, memory: 0.1, emotion: 0.1 },
          onLogConcrete: 0.5,
          clearedTimer: true,
          infoLogged: false,
          warnLogged: false,
          signalPassed: true,
        };
      case "successDefaultLogAndTimeout":
        return {
          response: { popupId: "B_ABSTRACT", modelVersion: "resp-v1" },
          infoLogged: true,
          infoParsedSession: "sess-2",
          validNonNegLatency: true,
          warnLogged: false,
        };
      case "backwardsAndRoundedClock":
        return {
          response: { popupId: null, modelVersion: "m" },
          onLogLatency: 0,
          warnLogged: false,
        };
      case "customThresholdsOnly":
      case "customShallowStrategyOnly":
        return {
          response: { popupId: "D_SOUND_ONLY", modelVersion: "m" },
          onLogPopup: "D_SOUND_ONLY",
          warnLogged: false,
        };
      case "timeoutAbortsSignalFailOpen":
        return {
          response: { popupId: null, modelVersion: "adapter-timeout" },
          abortedOnTimeout: true,
          warnLogged: true,
          warnTimeoutMentionsMs: true,
          onLogCalled: false,
        };
      case "adapterErrorFailOpen":
        return {
          response: { popupId: null, modelVersion: "adapter-err" },
          warnLogged: true,
          onLogCalled: false,
        };
    }
  },
  driver: async (h: { id: EvalCaseId }, observe) => {
    const infoLogs: Array<string> = [];
    const warnCalls: Array<Array<unknown>> = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation((...args: Array<unknown>) => {
      infoLogs.push(args.map(String).join(" "));
    });
    const warnSpy = vi.spyOn(console, "warn").mockImplementation((...args: Array<unknown>) => {
      warnCalls.push(args);
    });
    try {
      const baseResult: NormalizedDecisionResult = {
        modelVersion: "m",
        toneType: { choice: "personal_experience", confidence: 0.9 },
        elements: { space: 0.1, time: 0.1, sound: 0.1, memory: 0.1, emotion: 0.1 },
        concreteDetail: 0.5,
      };
      const logs: Array<DecisionLogEntry> = [];

      if (h.id === "successOnLog") {
        let tick = 100;
        let sawSignal = false;
        const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
        let clearCalls = 0;
        let response: Awaited<ReturnType<typeof evaluateDraft>>;
        try {
          response = await evaluateDraft({
            adapter: {
              modelVersion: "adapter-v1",
              evaluate: async ({ trackTitle, draftText, signal }) => {
                sawSignal =
                  signal instanceof AbortSignal && trackTitle === "Song" && draftText === "Good";
                tick = 112.6;
                return {
                  ...baseResult,
                  modelVersion: "resp-v2",
                  toneType: { choice: "objective_critique", confidence: 0.9 },
                };
              },
            },
            input: { draftSessionId: "sess-1", trackTitle: "Song", draftText: "Good" },
            now: () => tick,
            onLog: (entry) => logs.push(entry),
          });
        } finally {
          clearCalls = clearTimeoutSpy.mock.calls.length;
          clearTimeoutSpy.mockRestore();
        }
        observe("eval", {
          response,
          onLogEvent: logs[0]?.event ?? null,
          onLogSession: logs[0]?.draftSessionId ?? null,
          onLogModel: logs[0]?.modelVersion ?? null,
          onLogLatency: logs[0]?.latencyMs ?? null,
          onLogPopup: logs[0]?.decidedPopupId ?? null,
          onLogTone: logs[0]?.toneType ?? null,
          onLogElements: logs[0]?.elements ?? null,
          onLogConcrete: logs[0]?.concreteDetail ?? null,
          clearedTimer: clearCalls > 0,
          infoLogged: infoLogs.length > 0,
          warnLogged: warnCalls.length > 0,
          signalPassed: sawSignal,
        });
        return;
      }

      if (h.id === "successDefaultLogAndTimeout") {
        const response = await evaluateDraft({
          adapter: {
            modelVersion: "adapter-v1",
            evaluate: async () => {
              await new Promise((r) => {
                setTimeout(r, 15);
              });
              return {
                ...baseResult,
                modelVersion: "resp-v1",
                toneType: { choice: "abstract_only", confidence: 0.8 },
                concreteDetail: 0.1,
              };
            },
          },
          input: { draftSessionId: "sess-2", trackTitle: "Song", draftText: "Wow" },
        });
        const parsed = infoLogs[0] ? readLoggedDecision(infoLogs[0]) : null;
        observe("eval", {
          response,
          infoLogged: infoLogs.length === 1,
          infoParsedSession: parsed?.draftSessionId ?? null,
          validNonNegLatency:
            parsed !== null &&
            typeof parsed.latencyMs === "number" &&
            Number.isInteger(parsed.latencyMs) &&
            parsed.latencyMs >= 0,
          warnLogged: warnCalls.length > 0,
        });
        return;
      }

      if (h.id === "backwardsAndRoundedClock") {
        let tick = 500;
        const response = await evaluateDraft({
          adapter: {
            modelVersion: "m",
            evaluate: async () => {
              tick = 490;
              return baseResult;
            },
          },
          input: { draftSessionId: "sess-back", trackTitle: "T", draftText: "D" },
          now: () => tick,
          onLog: (entry) => logs.push(entry),
        });
        observe("eval", {
          response,
          onLogLatency: logs[0]?.latencyMs ?? null,
          warnLogged: warnCalls.length > 0,
        });
        return;
      }

      if (h.id === "customThresholdsOnly" || h.id === "customShallowStrategyOnly") {
        const isThresholdsCase = h.id === "customThresholdsOnly";
        const response = await evaluateDraft({
          adapter: {
            modelVersion: "m",
            evaluate: async () => ({
              ...baseResult,
              elements: { space: 0.1, time: 0.1, sound: 0.7, memory: 0.1, emotion: 0.1 },
              concreteDetail: isThresholdsCase ? 0.75 : 0.2,
            }),
          },
          input: { draftSessionId: "sess-strat", trackTitle: "T", draftText: "D" },
          ...(isThresholdsCase
            ? { thresholds: { ...DEFAULT_THRESHOLDS, DETAIL_DEEP: 0.9 } }
            : { shallowSingleStrategy: "widen" as const }),
          onLog: (entry) => logs.push(entry),
        });
        observe("eval", {
          response,
          onLogPopup: logs[0]?.decidedPopupId ?? null,
          warnLogged: warnCalls.length > 0,
        });
        return;
      }

      if (h.id === "timeoutAbortsSignalFailOpen") {
        let abortedOnTimeout = false;
        let safetyTimer: ReturnType<typeof setTimeout> | undefined;
        const response = await evaluateDraft({
          adapter: {
            modelVersion: "adapter-timeout",
            evaluate: ({ signal }) =>
              new Promise((resolve) => {
                safetyTimer = setTimeout(
                  () => resolve(new DecisionModelRequestError({ cause: new Error("safety") })),
                  80,
                );
                signal?.addEventListener("abort", () => {
                  abortedOnTimeout = true;
                });
              }),
          },
          input: { draftSessionId: "sess-to", trackTitle: "T", draftText: "D" },
          timeoutMs: 25,
          onLog: (entry) => logs.push(entry),
        });
        if (safetyTimer !== undefined) {
          clearTimeout(safetyTimer);
        }
        const warnFlat = warnCalls.flat();
        const timeoutErr = warnFlat.find(
          (x): x is { name: string; message: string } =>
            typeof x === "object" &&
            x !== null &&
            "name" in x &&
            x.name === "DecisionModelTimeoutError" &&
            "message" in x &&
            typeof x.message === "string",
        );
        observe("eval", {
          response,
          abortedOnTimeout,
          warnLogged: warnCalls.length > 0,
          warnTimeoutMentionsMs: timeoutErr !== undefined && timeoutErr.message.includes("25"),
          onLogCalled: logs.length > 0,
        });
        return;
      }

      // adapterErrorFailOpen
      const response = await evaluateDraft({
        adapter: {
          modelVersion: "adapter-err",
          evaluate: async () => new DecisionModelRequestError({ cause: new Error("down") }),
        },
        input: { draftSessionId: "sess-err", trackTitle: "T", draftText: "D" },
        onLog: (entry) => logs.push(entry),
      });
      observe("eval", {
        response,
        warnLogged: warnCalls.length > 0,
        onLogCalled: logs.length > 0,
      });
    } catch (error) {
      observe("threw", String(error));
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_EVAL);
    }
    const obs = trace.find((o) => o.checkpoint === "eval")?.value;
    if (!obs) {
      return violation("eval", "missing eval observation", L_EVAL);
    }
    return differs("eval", L_EVAL, obs, owed) ?? pass;
  },
});

// =====================================================================
// Property 5: Input & Event Schemas
// =====================================================================

type SchemaCaseId =
  | "assistInputTrimValid"
  | "assistInputWhitespaceEmpty"
  | "assistInputTooLong"
  | "eventEmptyHint"
  | "eventAssistShown"
  | "eventAssistDismissed"
  | "eventDraftSubmitted"
  | "eventDraftAbandoned"
  | "eventInvalidBounds";

const SCHEMA_CASES: ReadonlyArray<SchemaCaseId> = [
  "assistInputTrimValid",
  "assistInputWhitespaceEmpty",
  "assistInputTooLong",
  "eventEmptyHint",
  "eventAssistShown",
  "eventAssistDismissed",
  "eventDraftSubmitted",
  "eventDraftAbandoned",
  "eventInvalidBounds",
];

oracleProperty({
  id: "draft-assist/schemas",
  owns: ["src/draft-assist/schemas.ts"],
  law: {
    statement:
      "draftAssistInput and draftAssistEventInput trim strings, enforce length and integer bounds across all 5 event variants, and reject out-of-range or unknown inputs.",
    authority: AUTHORITY,
    limits: "Enumerates boundary and invalid cases for each schema variant.",
  },
  histories: {
    enumerated: SCHEMA_CASES.map((id) => ({ id })),
    states: [...SCHEMA_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: (h: { id: SchemaCaseId }) => {
    switch (h.id) {
      case "assistInputTrimValid":
        return {
          success: true,
          trimmedSession: "s1",
          trimmedTitle: "t".repeat(200),
          trimmedText: "d".repeat(200),
        };
      case "assistInputWhitespaceEmpty":
      case "assistInputTooLong":
      case "eventInvalidBounds":
        return { allRejected: true };
      default:
        return { success: true };
    }
  },
  driver: async (h: { id: SchemaCaseId }, observe) => {
    try {
      const { draftAssistInput, draftAssistEventInput } =
        await import("../../src/draft-assist/schemas.ts");

      if (h.id === "assistInputTrimValid") {
        const parsed = draftAssistInput.safeParse({
          draftSessionId: " s1 ",
          trackTitle: ` ${"t".repeat(200)} `,
          draftText: ` ${"d".repeat(200)} `,
        });
        observe(
          "schema",
          parsed.success
            ? {
                success: true,
                trimmedSession: parsed.data.draftSessionId,
                trimmedTitle: parsed.data.trackTitle,
                trimmedText: parsed.data.draftText,
              }
            : { success: false },
        );
        return;
      }

      if (h.id === "assistInputWhitespaceEmpty") {
        const checks = [
          draftAssistInput.safeParse({ draftSessionId: "   ", trackTitle: "t", draftText: "d" })
            .success,
          draftAssistInput.safeParse({ draftSessionId: "s", trackTitle: "  ", draftText: "d" })
            .success,
          draftAssistInput.safeParse({ draftSessionId: "s", trackTitle: "t", draftText: "   " })
            .success,
        ];
        observe("schema", { allRejected: checks.every((s) => !s) });
        return;
      }

      if (h.id === "assistInputTooLong") {
        const checks = [
          draftAssistInput.safeParse({
            draftSessionId: "s".repeat(129),
            trackTitle: "t",
            draftText: "d",
          }).success,
          draftAssistInput.safeParse({
            draftSessionId: "s",
            trackTitle: "t".repeat(201),
            draftText: "d",
          }).success,
          draftAssistInput.safeParse({
            draftSessionId: "s",
            trackTitle: "t",
            draftText: "d".repeat(201),
          }).success,
        ];
        observe("schema", { allRejected: checks.every((s) => !s) });
        return;
      }

      if (h.id === "eventEmptyHint") {
        const r = draftAssistEventInput.safeParse({
          event: "empty_hint_tapped",
          draftSessionId: " s1 ",
          angle: EMPTY_HINT_ANGLE_IDS[0],
        });
        observe("schema", { success: r.success && r.data.draftSessionId === "s1" });
        return;
      }

      if (h.id === "eventAssistShown") {
        const r1 = draftAssistEventInput.safeParse({
          event: "assist_shown",
          draftSessionId: " s1 ",
          popupId: ASSIST_POPUP_IDS[0],
          messageIndex: 0,
          messageAngle: MESSAGE_ANGLES[0],
          charCountAtShown: 0,
        });
        const r2 = draftAssistEventInput.safeParse({
          event: "assist_shown",
          draftSessionId: "s2",
          popupId: ASSIST_POPUP_IDS[1],
          messageIndex: 100,
          messageAngle: MESSAGE_ANGLES[1],
          charCountAtShown: 1000,
          modelVersion: "m".repeat(128),
        });
        observe("schema", { success: r1.success && r2.success });
        return;
      }

      if (h.id === "eventAssistDismissed") {
        const r = draftAssistEventInput.safeParse({
          event: "assist_dismissed",
          draftSessionId: " s1 ",
          popupId: ASSIST_POPUP_IDS[2],
          messageAngle: MESSAGE_ANGLES[2],
          method: "swipe",
        });
        observe("schema", { success: r.success });
        return;
      }

      if (h.id === "eventDraftSubmitted") {
        const r = draftAssistEventInput.safeParse({
          event: "draft_submitted",
          draftSessionId: " s1 ",
          finalCharCount: 1000,
          appendedAfterAssist: true,
          shownCount: 10,
          shownPopupIds: Array.from({ length: 10 }, () => ASSIST_POPUP_IDS[0]),
        });
        observe("schema", { success: r.success });
        return;
      }

      if (h.id === "eventDraftAbandoned") {
        const r = draftAssistEventInput.safeParse({
          event: "draft_abandoned",
          draftSessionId: " s1 ",
          lastShownPopupId: ASSIST_POPUP_IDS[0],
          lastMessageAngle: MESSAGE_ANGLES[0],
          shownCount: 0,
          shownPopupIds: [],
        });
        observe("schema", { success: r.success });
        return;
      }

      // eventInvalidBounds
      const badInputs: Array<unknown> = [
        { event: "unknown_evt", draftSessionId: "s" },
        { event: "empty_hint_tapped", draftSessionId: " ", angle: "mood" },
        { event: "empty_hint_tapped", draftSessionId: "s".repeat(129), angle: "mood" },
        { event: "empty_hint_tapped", draftSessionId: "s", angle: "bad_angle" },
        {
          event: "assist_shown",
          draftSessionId: " ",
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s".repeat(129),
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: -1,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 101,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 1.5,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: -1,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: 1001,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
          modelVersion: "m".repeat(129),
        },
        {
          event: "assist_dismissed",
          draftSessionId: " ",
          popupId: "B_ABSTRACT",
          messageAngle: "zoom_in",
          method: "button",
        },
        {
          event: "assist_dismissed",
          draftSessionId: "s".repeat(129),
          popupId: "B_ABSTRACT",
          messageAngle: "zoom_in",
          method: "button",
        },
        {
          event: "assist_dismissed",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageAngle: "zoom_in",
          method: "esc",
        },
        {
          event: "draft_submitted",
          draftSessionId: " ",
          finalCharCount: 0,
          appendedAfterAssist: false,
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s".repeat(129),
          finalCharCount: 0,
          appendedAfterAssist: false,
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: -1,
          appendedAfterAssist: false,
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 1001,
          appendedAfterAssist: false,
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 1.5,
          appendedAfterAssist: false,
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 10,
          appendedAfterAssist: false,
          shownCount: -1,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 10,
          appendedAfterAssist: false,
          shownCount: 11,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 10,
          appendedAfterAssist: false,
          shownCount: 1.5,
          shownPopupIds: [],
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 10,
          appendedAfterAssist: false,
          shownCount: 1,
          shownPopupIds: Array.from({ length: 11 }, () => "B_ABSTRACT"),
        },
        {
          event: "draft_abandoned",
          draftSessionId: " ",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s".repeat(129),
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: -1,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 11,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 1.5,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 1,
          shownPopupIds: Array.from({ length: 11 }, () => "B_ABSTRACT"),
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "BAD_POPUP",
          messageIndex: 0,
          messageAngle: "zoom_in",
          charCountAtShown: 0,
        },
        {
          event: "assist_shown",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageIndex: 0,
          messageAngle: "bad_angle",
          charCountAtShown: 0,
        },
        {
          event: "assist_dismissed",
          draftSessionId: "s",
          popupId: "BAD_POPUP",
          messageAngle: "zoom_in",
          method: "button",
        },
        {
          event: "assist_dismissed",
          draftSessionId: "s",
          popupId: "B_ABSTRACT",
          messageAngle: "bad_angle",
          method: "button",
        },
        {
          event: "draft_submitted",
          draftSessionId: "s",
          finalCharCount: 10,
          appendedAfterAssist: "yes",
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "BAD_POPUP",
          lastMessageAngle: "zoom_in",
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "bad_angle",
          shownCount: 0,
          shownPopupIds: [],
        },
        {
          event: "draft_abandoned",
          draftSessionId: "s",
          lastShownPopupId: "B_ABSTRACT",
          lastMessageAngle: "zoom_in",
          shownCount: 1,
          shownPopupIds: ["BAD_POPUP"],
        },
      ];
      observe("schema", {
        allRejected: badInputs.every((inp) => !draftAssistEventInput.safeParse(inp).success),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_SCHEMA);
    }
    const obs = trace.find((o) => o.checkpoint === "schema")?.value;
    if (!obs) {
      return violation("schema", "missing schema observation", L_SCHEMA);
    }
    return differs("schema", L_SCHEMA, obs, owed) ?? pass;
  },
});
