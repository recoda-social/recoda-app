import { describe, expect, test } from "vite-plus/test";
import { pickMoment, salience } from "./moment";
import type { TempoMap } from "./tempo";

/** 0.5 秒ごとの拍（120 BPM）。strengths に拍ごとの強さを並べる。 */
function tempoOf(strengths: Array<number>, downbeat = 0): TempoMap {
  return {
    period: 0.5,
    offset: 0.1,
    drive: 0.3,
    strengths: Float32Array.from(strengths),
    percussion: { ratio: 0.3, jump: 9, score: 0.5 },
    downbeat,
  };
}

describe("pickMoment", () => {
  test("範囲の中でいちばん早い目立つ拍を選ぶ", () => {
    // 6 番目（3.1 秒）と 10 番目（5.1 秒）が強い。2 秒からなら 6 番目を選ぶ。
    const tempo = tempoOf([0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.9, 0.2, 0.2, 0.2, 0.9, 0.2, 0.2, 0.2]);
    expect(pickMoment(tempo, { from: 2, to: 6, downbeatOnly: false })).toBeCloseTo(3.1);
  });

  test("範囲より前の拍は選ばない", () => {
    const tempo = tempoOf([0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.9, 0.2, 0.2, 0.2, 0.9, 0.2, 0.2, 0.2]);
    expect(pickMoment(tempo, { from: 3.2, to: 6, downbeatOnly: false })).toBeCloseTo(5.1);
  });

  test("静かなところから音が大きくなる拍（盛り上がり）を目立つ拍として選ぶ", () => {
    const quiet = Array.from({ length: 8 }, () => 0.15);
    const loud = Array.from({ length: 8 }, () => 0.6);
    const tempo = tempoOf([...quiet, ...loud, ...quiet]);
    expect(salience(tempo, 8)).toBeGreaterThan(salience(tempo, 9));
    expect(pickMoment(tempo, { from: 0.3, to: 6, downbeatOnly: false })).toBeCloseTo(4.1);
  });

  test("目立つ拍がなければ、範囲の中でいちばん目立つ拍を選ぶ", () => {
    const tempo = tempoOf([0.1, 0.1, 0.1, 0.25, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]);
    expect(pickMoment(tempo, { from: 0.5, to: 2, downbeatOnly: false })).toBeCloseTo(1.6);
  });

  test("小節の頭だけを候補にできる", () => {
    const tempo = tempoOf(
      Array.from({ length: 16 }, () => 0.5),
      1,
    );
    // 小節の頭は 1, 5, 9, 13 番目。1.2 秒より後では 5 番目（2.6 秒）。
    expect(pickMoment(tempo, { from: 1.2, to: 6, downbeatOnly: true })).toBeCloseTo(2.6);
  });

  test("範囲に拍がなければ null", () => {
    const tempo = tempoOf([0.5, 0.5]);
    expect(pickMoment(tempo, { from: 5, to: 6, downbeatOnly: false })).toBeNull();
  });
});
