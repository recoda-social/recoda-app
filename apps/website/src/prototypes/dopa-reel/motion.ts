import type { ReelAudio } from "./reel-audio";

/**
 * 画面を動かす基準を、1 つの基準につき 1 つの動き方に決めたもの。どの案でも同じ対応を守る。
 *
 * | 基準 | 動き方 | 使ってよい値 |
 * |---|---|---|
 * | 拍の瞬間 | 打つ：一瞬はねて戻る。残像を出す | 位置・傾きのずれ、残像の発生 |
 * | 拍の中の位置 | 呼吸：拍でふくらみ、次の拍までにしぼむ | 大きさ（scale）だけ |
 * | 何拍進んだか | 巡る：テンポの速さで回る | 回転・円を描く位置 |
 * | 経過時間 | 漂う：ゆっくり位置がずれる | 位置（小さく） |
 * | 低音の音量 | 灯る：明るさが満ち引きする | 不透明度・明るさだけ |
 * | 指・端末の傾き・スクロール | 傾く・沈む | 3D の傾き、奥行き |
 *
 * 曲が鳴っていないあいだは、操作による動き以外はすべて止まる（on が 0 へ下がる）。
 */
export type Motion = {
  /** 曲が鳴っているか（0〜1）。鳴り始めと止まりで 250ms ほどかけて切り替わる。 */
  on: number;
  /** このフレームが拍の瞬間か。 */
  beat: boolean;
  /** 拍の強さ（0〜1）。 */
  strength: number;
  /** 打つ：拍の瞬間に強さぶん立ち上がり、拍の 3 割ほどの時間で 0 へ戻る。 */
  impact: number;
  /** 拍ごとに 1 と -1 を行き来する。打つ向きを左右交互にするため。 */
  side: number;
  /** 呼吸（0〜1）。 */
  breath: number;
  /** 巡る：曲の頭から何拍進んだか。拍の瞬間に少し先へ押す。 */
  travel: number;
  /** 漂う：-1〜1 の、ゆっくり変わる 2 つの値。 */
  drift: { x: number; y: number };
  /** 灯る（0〜1）。点滅に見えないよう、低音の音量をゆっくりならす。 */
  light: number;
  /** 1 拍の長さ（ms）。 */
  period: number;
  /** 曲全体の勢い（0〜1）。拍の強さの中央値。光の土台の明るさに使う。 */
  drive: number;
  /** 小節の何拍目か（0 が 1 拍目、4 拍子）。分からないときは -1。 */
  bar: number;
};

/** 毎フレーム呼ぶ関数を作る。呼ぶたびに、そのフレームの Motion を返す。 */
export function createMotion(audio: ReelAudio) {
  let last = performance.now();
  let on = 0;
  let impact = 0;
  let travel = 0;
  let shown = 0;
  let clock = 0;
  let light = 0;
  let side = 1;
  let prevPhase = 0;
  return (now: number): Motion => {
    const dt = Math.min(64, now - last);
    last = now;
    const bass = audio.bass();
    const detected = audio.beat(now, bass);
    const groove = audio.groove(now);
    const playing = groove !== null;
    on += ((playing ? 1 : 0) - on) * (1 - Math.exp(-dt / 250));
    const period = groove?.period ?? 500;
    // 拍の瞬間：拍の位置が求まっていれば弱い拍も数え、強さで大きさを変える。
    const wrapped = groove !== null && groove.phase < prevPhase;
    prevPhase = groove?.phase ?? 0;
    const strength = groove?.strength ?? 0;
    const beat = playing && (detected || wrapped) && strength > 0.08;
    if (playing) {
      travel += dt / period;
      clock += dt / 1000;
    }
    if (beat) {
      impact = strength;
      side = -side;
      travel += 0.3 * strength;
    }
    impact *= Math.exp(-dt / (period * 0.3));
    shown += (travel - shown) * (1 - Math.exp(-dt / 120));
    light += (bass - light) * (1 - Math.exp(-dt / 220));
    return {
      on,
      beat,
      strength,
      impact: impact * on,
      side,
      breath: (groove?.swell ?? 0) * on,
      travel: shown,
      drift: { x: Math.sin(clock * 0.23) * on, y: Math.cos(clock * 0.17) * on },
      light: light * on,
      period,
      drive: (groove?.drive ?? 0) * on,
      bar: groove?.bar ?? -1,
    };
  };
}
