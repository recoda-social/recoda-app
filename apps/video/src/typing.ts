// 入力欄に感想を打つ様子を、iOS のローマ字入力で再現する。
// 約 130 字の感想のうち、前半（113 字）は入力済みの状態から始め、最後の 1 フレーズ（17 字）だけを打ち切って送信する。

/** ショット開始時点で既に入力されている前半の文章（113 文字）。 */
const EXISTING_TEXT =
  "終電を逃して歩いた夜の帰り道、街灯の明かりが濡れたアスファルトに滲む景色を思い出す曲。少し歪んだシンセの奥でリズムだけが淡々と進んでいく感じが、誰にも急かされない深夜の空気と重なる。イヤホン越しに流していると、冷たい夜風の中で";

type Segment = { keys: string; text: string };

/** 最後に打ち切るフレーズ（17 文字）。合計ちょうど 130 文字。 */
const SEGMENTS: Array<Segment> = [
  { keys: "mou", text: "もう" },
  { keys: "hitoekibunndake", text: "一駅分だけ" },
  { keys: "aruite", text: "歩いて" },
  { keys: "kaeritakunaru。", text: "帰りたくなる。" },
];

const TYPED_TEXT = SEGMENTS.map((s) => s.text).join("");

/** 投稿する感想の全文（130 文字）。 */
export const POST_TEXT = EXISTING_TEXT + TYPED_TEXT;

const KANA = new Map([
  ["nn", "ん"],
  ["mo", "も"],
  ["hi", "ひ"],
  ["to", "と"],
  ["ki", "き"],
  ["bu", "ぶ"],
  ["da", "だ"],
  ["ke", "け"],
  ["ru", "る"],
  ["te", "て"],
  ["ka", "か"],
  ["ri", "り"],
  ["ta", "た"],
  ["ku", "く"],
  ["na", "な"],
  ["a", "あ"],
  ["i", "い"],
  ["u", "う"],
  ["e", "え"],
  ["o", "お"],
  ["、", "、"],
  ["。", "。"],
]);

/** 打ったローマ字をかなに変える。まだかなにならない子音は、ローマ字のまま残す。 */
function romajiToKana(keys: string): string {
  let out = "";
  let i = 0;
  while (i < keys.length) {
    const ch = keys[i];
    const next = keys[i + 1];
    if (next !== undefined && ch === next && ch !== "n" && /[bcdfghjkmpqrstvwxyz]/.test(ch)) {
      out += "っ";
      i += 1;
      continue;
    }
    const match = [3, 2, 1].map((n) => keys.slice(i, i + n)).find((k) => KANA.has(k));
    if (match === undefined) {
      out += ch;
      i += 1;
      continue;
    }
    out += KANA.get(match);
    i += match.length;
  }
  return out;
}

/** 1 キーにかけるフレーム数（毎秒約 13.5 キー）と、確定前の候補選択ホールド。 */
const FRAMES_PER_KEY = 2.2;
const COMMIT_HOLD = 4;

export type TypingState = {
  committed: string;
  composing: string;
  candidates: Array<string>;
  choosing: boolean;
  pressedKey: string | null;
};

type Step = { at: number; segment: number; typed: number; choosing: boolean };

type StepPlan = { steps: Array<Step>; length: number };

function buildSteps(): StepPlan {
  const steps: Array<Step> = [];
  let t = 0;
  SEGMENTS.forEach((segment, index) => {
    for (let k = 1; k <= segment.keys.length; k++) {
      steps.push({ at: t, segment: index, typed: k, choosing: false });
      t += FRAMES_PER_KEY;
    }
    steps.push({ at: t, segment: index, typed: segment.keys.length, choosing: true });
    t += COMMIT_HOLD;
  });
  return { steps, length: t };
}

const { steps: STEPS, length: TYPING_LENGTH } = buildSteps();

/** 打ち始めから打ち終わりまでのフレーム数（100f = 3.33 秒）。 */
export const TYPING_FRAMES = Math.ceil(TYPING_LENGTH);

function candidatesFor(segment: Segment, kana: string): Array<string> {
  if (kana === segment.text) {
    return [kana, `${kana}…`];
  }
  return [segment.text, kana];
}

/** 打ち始めてから frame フレーム目の入力欄の状態。 */
export function typingAt(frame: number): TypingState {
  const idle: TypingState = {
    committed: EXISTING_TEXT,
    composing: "",
    candidates: [],
    choosing: false,
    pressedKey: null,
  };
  if (frame < 0) {
    return idle;
  }
  if (frame >= TYPING_LENGTH) {
    return { ...idle, committed: POST_TEXT };
  }
  const step = STEPS.findLast((s) => s.at <= frame);
  if (step === undefined) {
    return idle;
  }
  const segment = SEGMENTS[step.segment];
  const committed =
    EXISTING_TEXT +
    SEGMENTS.slice(0, step.segment)
      .map((s) => s.text)
      .join("");
  const typedKeys = segment.keys.slice(0, step.typed);
  const kana = romajiToKana(typedKeys);
  const keyHeld = !step.choosing && frame - step.at < FRAMES_PER_KEY * 0.72;
  return {
    committed,
    composing: kana,
    candidates: candidatesFor(segment, kana),
    choosing: step.choosing,
    pressedKey: keyHeld ? (typedKeys.at(-1) ?? null) : null,
  };
}
