import type { TempoMap } from "./tempo";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 拍 from から to の手前までの強さの平均。範囲の外は数えない。 */
function meanStrength(strengths: Float32Array, from: number, to: number) {
  let sum = 0;
  let n = 0;
  for (let k = Math.max(0, from); k < Math.min(strengths.length, to); k++) {
    sum += strengths[k] ?? 0;
    n++;
  }
  return n > 0 ? sum / n : 0;
}

/** k 番目の拍が小節の頭（1 拍目）か。 */
const isDownbeat = (tempo: TempoMap, k: number) => (((k - tempo.downbeat) % 4) + 4) % 4 === 0;

/**
 * k 番目の拍の目立ちやすさ。次の 3 つを足す。
 * - 拍そのものの強さ（0〜1）
 * - 盛り上がり：その拍から続く 4 拍の強さが、直前の 4 拍の平均より上がった量。0.3 上がれば満点で 0.3 を足す（サビの入りなど）。
 * - 小節の頭なら 0.15 を足す。ポップスでは 1 拍目にキックとシンバルが重なり、区切りとして聞こえるため。
 */
export function salience(tempo: TempoMap, k: number) {
  const { strengths } = tempo;
  // その拍自身が強くないときは数えない。盛り上がる手前の弱い拍が、後ろの強い拍の分まで目立たないように。
  const ahead = Math.min(strengths[k] ?? 0, meanStrength(strengths, k, k + 4));
  const rise = clamp01((ahead - meanStrength(strengths, k - 4, k)) / 0.3);
  return (strengths[k] ?? 0) + 0.3 * rise + (isDownbeat(tempo, k) ? 0.15 : 0);
}

/** 曲全体の拍の目立ちやすさのうち、上から 25% に入る値。これ以上を「目立つ拍」とする（最低 0.4）。 */
function threshold(tempo: TempoMap) {
  const all = Array.from({ length: tempo.strengths.length }, (_, k) => salience(tempo, k)).sort(
    (a, b) => a - b,
  );
  return Math.max(0.4, all[Math.floor((all.length - 1) * 0.75)] ?? 0);
}

/**
 * 曲の from 秒から to 秒までのうち、いちばん早く来る目立つ拍の時刻（秒）を返す。
 * 目立つ拍がなければ、その範囲で目立ちやすさがいちばん大きい拍を選ぶ（遅い拍ほど少し割り引く）。
 * downbeatOnly のときは小節の頭だけを候補にする。範囲に拍がなければ null。
 */
export function pickMoment(
  tempo: TempoMap,
  range: { from: number; to: number; downbeatOnly: boolean },
): number | null {
  const { from, to, downbeatOnly } = range;
  if (to < from) {
    return null;
  }
  const first = Math.max(0, Math.ceil((from - tempo.offset) / tempo.period));
  const last = Math.min(tempo.strengths.length - 1, Math.floor((to - tempo.offset) / tempo.period));
  const bar = threshold(tempo);
  let best: { time: number; score: number } | null = null;
  for (let k = first; k <= last; k++) {
    if (downbeatOnly && !isDownbeat(tempo, k)) {
      continue;
    }
    const time = tempo.offset + k * tempo.period;
    const value = salience(tempo, k);
    if (value >= bar) {
      return time;
    }
    const score = value * (1 - (0.3 * (time - from)) / Math.max(0.001, to - from));
    if (!best || score > best.score) {
      best = { time, score };
    }
  }
  return best?.time ?? null;
}
