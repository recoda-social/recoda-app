import { createTaggedError } from "errore";

/** 試聴音源を最初から最後まで読み、拍の位置を前もって求めた結果。 */
export type TempoMap = {
  /** 1 拍の長さ（秒）。 */
  period: number;
  /** 最初の拍の位置（秒）。 */
  offset: number;
  /** 曲全体の跳ねやすさ（0〜1）。拍の跳ねの中央値を、strengths と同じ物差しで測る。 */
  drive: number;
  /**
   * 拍ごとの強さ（0〜1）。k 番目の拍は offset + k * period 秒にある。
   * 曲ごとに正規化しない。拍の瞬間に音量が何 dB 跳ね上がるかを、どの曲にも同じ物差しで当てる。
   * そのため、ドラムが鋭く鳴る曲は強く、ゆったりした曲は弱くなる。
   */
  strengths: Float32Array;
  /** 打楽器らしさ。ratio は打楽器の成分の割合、jump は打楽器だけの拍の跳ね（dB）、score はそれをまとめた 0〜1。 */
  percussion: { ratio: number; jump: number; score: number };
  /** 小節の頭（1 拍目）の位置。k 番目の拍は、(k - downbeat) を 4 で割った余りが小節の何拍目か（0 が 1 拍目）を表す。 */
  downbeat: number;
};

/**
 * 小節の頭を推定する。4 拍子とみなし、4 通りのずらし方のうち、そこに来る拍の強さの平均がいちばん大きいものを 1 拍目とする。
 * ポップスはたいてい 1 拍目にキックとシンバルが重なり、いちばん強く跳ねるため。
 */
function downbeatOf(strengths: Float32Array) {
  const sums = [0, 0, 0, 0];
  const counts = [0, 0, 0, 0];
  strengths.forEach((s, k) => {
    sums[k % 4] = (sums[k % 4] ?? 0) + s;
    counts[k % 4] = (counts[k % 4] ?? 0) + 1;
  });
  let best = 0;
  for (let r = 1; r < 4; r++) {
    if (
      (sums[r] ?? 0) / Math.max(1, counts[r] ?? 0) >
      (sums[best] ?? 0) / Math.max(1, counts[best] ?? 0)
    ) {
      best = r;
    }
  }
  return best;
}

class TempoError extends createTaggedError({
  name: "TempoError",
  message: "試聴音源の拍を求められない",
}) {}

/** 音の強さを読む細かさ。44.1kHz で約 11.6ms ごと。 */
const HOP = 512;
const MIN_BPM = 60;
const MAX_BPM = 180;
/** 拍の跳ねがこれ以下なら、拍として見せない（dB）。 */
const PUNCH_FLOOR_DB = 4;
/** 拍の跳ねがこれ以上なら、いちばん強く見せる（dB）。 */
const PUNCH_FULL_DB = 13;
/** 低音（キック）の跳ねの物差し。低音は全体より大きく跳ねるので、幅を広く取る（dB）。 */
const LOW_FLOOR_DB = 8;
const LOW_FULL_DB = 24;
/** 詰まりを、拍の強さとしてどこまで認めるか。跳ねる拍ほどの強さにはしない。 */
const DENSE_WEIGHT = 0.85;
/** 打楽器だけの跳ねの物差し（dB）。7 dB 以下で 0、15 dB 以上で 1。 */
const DRUM_FLOOR_DB = 7;
const DRUM_FULL_DB = 15;

/** 区間ごとの音の強さ（RMS）を、耳の感じ方に近づけるため対数で縮める。 */
function envelope(samples: Float32Array) {
  const frames = Math.floor(samples.length / HOP);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      const v = samples[i] ?? 0;
      sum += v * v;
    }
    out[f] = Math.log1p(100 * Math.sqrt(sum / HOP));
  }
  return out;
}

/** 区間ごとの音の大きさを dB で返す。曲どうしで同じ物差しで比べるため、正規化しない。 */
function decibels(samples: Float32Array) {
  const frames = Math.floor(samples.length / HOP);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * HOP; i < (f + 1) * HOP; i++) {
      const v = samples[i] ?? 0;
      sum += v * v;
    }
    out[f] = 20 * Math.log10(Math.sqrt(sum / HOP) + 1e-5);
  }
  return out;
}

/** 拍 at の直後の山（dB）と、直前の半拍のいちばん静かなところからの跳ね（dB）。 */
function jumpAt(db: Float32Array, at: number, p: number) {
  let peak = -200;
  for (let f = at - 2; f <= at + 4; f++) {
    peak = Math.max(peak, db[f] ?? -200);
  }
  let floor = 200;
  for (let f = Math.round(at - p / 2); f < at - 1; f++) {
    floor = Math.min(floor, db[f] ?? 200);
  }
  return { peak, jump: floor === 200 ? 0 : Math.max(0, peak - floor) };
}

/**
 * 詰まり（0〜1）：拍から次の拍までの、音の大きさと明るさ。
 * ギターやシンセが鳴り続ける曲は拍の跳ねが小さいが、大きく明るい音で埋まっていて、強く聞こえる。
 * 大きさ：平均 -14 dB で 0、-8 dB で 1。明るさ：5kHz 以上の音が全体の 15% で 0、27% で 1。2 つを掛ける。
 */
function denseness(db: Float32Array, highDb: Float32Array, at: number, p: number) {
  let full = 0;
  let high = 0;
  let n = 0;
  for (let f = at; f < at + p && f < db.length; f++) {
    full += 10 ** ((db[f] ?? -100) / 20);
    high += 10 ** ((highDb[f] ?? -100) / 20);
    n++;
  }
  if (n === 0 || full === 0) {
    return 0;
  }
  const loud = clamp01((20 * Math.log10(full / n) + 14) / 6);
  const bright = clamp01((high / full - 0.15) / 0.12);
  return loud * bright;
}

/** 音が急に強くなった量（立ち上がり）。低音を重く数える。 */
function onsets(low: Float32Array, full: Float32Array) {
  const out = new Float32Array(low.length);
  for (let f = 1; f < low.length; f++) {
    const a = Math.max(0, (low[f] ?? 0) - (low[f - 1] ?? 0));
    const b = Math.max(0, (full[f] ?? 0) - (full[f - 1] ?? 0));
    out[f] = a + 0.5 * b;
  }
  // 拍のわずかな揺れを許すため、前後 1 区間でならす。
  const smooth = new Float32Array(out.length);
  for (let f = 1; f < out.length - 1; f++) {
    smooth[f] = ((out[f - 1] ?? 0) + 2 * (out[f] ?? 0) + (out[f + 1] ?? 0)) / 4;
  }
  return smooth;
}

/** 周期 p・位相 phase の格子に乗る立ち上がりの平均。 */
function comb(odf: Float32Array, p: number, phase: number) {
  let sum = 0;
  let n = 0;
  for (let x = phase; x < odf.length; x += p) {
    sum += odf[Math.round(x)] ?? 0;
    n++;
  }
  return n > 0 ? sum / n : 0;
}

function percentile(values: Float32Array, q: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 決めた帯域だけを取り出した波形を、オフラインで描き出す。 */
async function filtered(buffer: AudioBuffer, type: BiquadFilterType, frequency: number) {
  const offline = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
  const source = offline.createBufferSource();
  source.buffer = buffer;
  const filter = offline.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  source.connect(filter);
  filter.connect(offline.destination);
  source.start();
  const rendered = await offline
    .startRendering()
    .catch((error: unknown) => new TempoError({ cause: error }));
  if (rendered instanceof Error) {
    return rendered;
  }
  return rendered.getChannelData(0);
}

/** 打楽器と持続音を分けるときの、周波数を読む細かさ。1024 点で約 23ms ごと。 */
const FFT_SIZE = 1024;
/** 使う周波数の範囲。192 本で約 8kHz まで。 */
const BINS = 192;
/** 中央値をとる幅。時間方向と周波数方向で同じ幅にする。 */
const KERNEL = 9;

/** その場で書き換える基数 2 の高速フーリエ変換。 */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i] ?? 0;
      re[i] = re[j] ?? 0;
      re[j] = tr;
      const ti = im[i] ?? 0;
      im[i] = im[j] ?? 0;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle);
    const wi = Math.sin(angle);
    const half = len / 2;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const vr = (re[b] ?? 0) * cr - (im[b] ?? 0) * ci;
        const vi = (re[b] ?? 0) * ci + (im[b] ?? 0) * cr;
        re[b] = (re[a] ?? 0) - vr;
        im[b] = (im[a] ?? 0) - vi;
        re[a] = (re[a] ?? 0) + vr;
        im[a] = (im[a] ?? 0) + vi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

const yieldToMain = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

/**
 * 打楽器らしさ（0〜1）。音を「時間方向に短く途切れる成分（ドラム）」と「周波数方向に横へ伸びる成分（声・ギター・ピアノ）」に分けて測る。
 * - 割合：全体の音のうち、打楽器の成分が占める割合。0.28 以下で 0、0.42 以上で 1。
 * - 跳ね：拍の瞬間に、打楽器の成分だけが何 dB 跳ね上がるか（中央値）。9 dB 以下で 0、14 dB 以上で 1。
 * どちらか一方が大きければ、打楽器が曲を引っぱっているとみなす。声とギターが主役のゆったりした曲は、どちらも小さい。
 */
async function percussiveness(
  samples: Float32Array,
  sampleRate: number,
  grid: { offset: number; period: number },
) {
  const frames = Math.max(0, Math.floor((samples.length - FFT_SIZE) / FFT_SIZE));
  const mag = new Float32Array(frames * BINS);
  const window = Float32Array.from(
    { length: FFT_SIZE },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE),
  );
  const re = new Float64Array(FFT_SIZE);
  const im = new Float64Array(FFT_SIZE);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = (samples[f * FFT_SIZE + i] ?? 0) * (window[i] ?? 0);
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < BINS; k++) {
      mag[f * BINS + k] = Math.hypot(re[k] ?? 0, im[k] ?? 0);
    }
    if (f % 256 === 255) {
      await yieldToMain();
    }
  }
  const half = KERNEL >> 1;
  const column = new Float32Array(KERNEL);
  const median = () => column.sort()[half] ?? 0;
  const percussive = new Float32Array(frames);
  let percTotal = 0;
  let total = 0;
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < BINS; k++) {
      for (let j = 0; j < KERNEL; j++) {
        column[j] = mag[Math.min(frames - 1, Math.max(0, f + j - half)) * BINS + k] ?? 0;
      }
      const harmonic = median();
      for (let j = 0; j < KERNEL; j++) {
        column[j] = mag[f * BINS + Math.min(BINS - 1, Math.max(0, k + j - half))] ?? 0;
      }
      const drum = median();
      const power = (mag[f * BINS + k] ?? 0) ** 2;
      const share = (drum * drum) / (drum * drum + harmonic * harmonic + 1e-12);
      percussive[f] = (percussive[f] ?? 0) + power * share;
      percTotal += power * share;
      total += power;
    }
    if (f % 64 === 63) {
      await yieldToMain();
    }
  }
  const fps = sampleRate / FFT_SIZE;
  const p = grid.period * fps;
  const db = Float32Array.from(percussive, (v) => 10 * Math.log10(v + 1e-9));
  const jumps: Array<number> = [];
  // 拍ごとの打楽器だけの跳ね。添字は拍の番号に揃える。
  const beats: Array<number> = [];
  for (let k = 0; ; k++) {
    const at = Math.round(grid.offset * fps + k * p);
    if (at + 2 >= frames) {
      break;
    }
    if (at - p / 2 < 0) {
      beats.push(0);
      continue;
    }
    let peak = -999;
    for (let f = at - 1; f <= at + 2; f++) {
      peak = Math.max(peak, db[f] ?? -999);
    }
    let floor = 999;
    for (let f = Math.round(at - p / 2); f < at; f++) {
      floor = Math.min(floor, db[f] ?? 999);
    }
    jumps.push(peak - floor);
    beats.push(peak - floor);
  }
  const ratio = total > 0 ? percTotal / total : 0;
  const jump = percentile(Float32Array.from(jumps), 0.5);
  const score = Math.max(clamp01((ratio - 0.28) / 0.14), clamp01((jump - 9) / 5));
  return { ratio, jump, score, beats: Float32Array.from(beats) };
}

/**
 * 試聴音源（約 30 秒）を読み、テンポと拍の位置と強さを求める。
 * 再生中の低音の山を拍とみなすやり方は、ボーカルやピアノの立ち上がりも拍と取り違える。
 * 曲全体を先に読めば、規則正しく並ぶ立ち上がりだけを拍として選べる。
 */
export async function analyzeTempo(ctx: BaseAudioContext, url: string) {
  const response = await fetch(url).catch((error: unknown) => new TempoError({ cause: error }));
  if (response instanceof Error) {
    return response;
  }
  const bytes = await response
    .arrayBuffer()
    .catch((error: unknown) => new TempoError({ cause: error }));
  if (bytes instanceof Error) {
    return bytes;
  }
  const buffer = await ctx
    .decodeAudioData(bytes)
    .catch((error: unknown) => new TempoError({ cause: error }));
  if (buffer instanceof Error) {
    return buffer;
  }
  const [low, high] = await Promise.all([
    filtered(buffer, "lowpass", 180),
    filtered(buffer, "highpass", 5000),
  ]);
  if (low instanceof Error) {
    return low;
  }
  if (high instanceof Error) {
    return high;
  }
  const fullEnv = envelope(buffer.getChannelData(0));
  const odf = onsets(envelope(low), fullEnv);
  const fps = buffer.sampleRate / HOP;

  // 60〜180 BPM を 0.5 刻みで試し、立ち上がりが最もよく乗る周期と位相を選ぶ。
  // 速すぎる・遅すぎる候補は、100 BPM を中心に 1 オクターブ幅でゆるく割り引く。
  let best = { score: 0, bpm: 120, phase: 0 };
  const scores: Array<number> = [];
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const p = (60 / bpm) * fps;
    const prior = Math.exp(-0.5 * Math.log2(bpm / 100) ** 2);
    let top = 0;
    let topPhase = 0;
    for (let phase = 0; phase < p; phase += 1) {
      const s = comb(odf, p, phase);
      if (s > top) {
        top = s;
        topPhase = phase;
      }
    }
    const score = top * prior;
    scores.push(score);
    if (score > best.score) {
      best = { score, bpm, phase: topPhase };
    }
  }
  const p = (60 / best.bpm) * fps;
  const db = decibels(buffer.getChannelData(0));
  const lowDb = decibels(low);
  const highDb = decibels(high);
  const count = Math.max(0, Math.floor((db.length - best.phase) / p));
  const jumps = new Float32Array(count);
  const lowJumps = new Float32Array(count);
  const levels = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const at = Math.round(best.phase + k * p);
    // 跳ね：拍の直後の山が、直前の半拍のいちばん静かなところより何 dB 大きいか。全体と低音で別に測る。
    const full = jumpAt(db, at, p);
    jumps[k] = full.jump;
    lowJumps[k] = jumpAt(lowDb, at, p).jump;
    levels[k] = full.peak;
  }
  // 打楽器の成分を先に分けておく。ギターや声に埋もれたドラムの拍も、打楽器だけの跳ねで拾える。
  const percussion = await percussiveness(buffer.getChannelData(0), buffer.sampleRate, {
    offset: best.phase / fps,
    period: 60 / best.bpm,
  });
  // 打楽器が曲を引っぱっていない曲（声とギターが主役）は、拍の強さを全体に下げる。最も低くて 0.35 倍。
  // 打楽器らしさが 0.6 以上なら、打楽器が十分に引っぱっているとみなして下げない。
  const scale = 0.35 + 0.65 * Math.min(1, percussion.score / 0.6);
  const strengths = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    const at = Math.round(best.phase + k * p);
    const density = denseness(db, highDb, at, p);
    const jump = jumps[k] ?? 0;
    // 聞こえ方に比例させる：跳ねが 4 dB 以下なら 0、13 dB 以上なら 1。どの曲でも同じ物差しを使う。
    // 全体の跳ね（スネアやギターも含む）と、低音の跳ね（キック）を半分ずつ。キックが鳴る曲ほど強い。
    const punch =
      0.5 * clamp01((jump - PUNCH_FLOOR_DB) / (PUNCH_FULL_DB - PUNCH_FLOOR_DB)) +
      0.5 * clamp01(((lowJumps[k] ?? 0) - LOW_FLOOR_DB) / (LOW_FULL_DB - LOW_FLOOR_DB));
    // 際立ち：直前 8 拍の跳ねの中央値より大きく跳ねた拍（サビの入り、ドロップ）を足す。
    const recent = jumps.slice(Math.max(0, k - 8), k);
    const usual = recent.length > 0 ? percentile(recent, 0.5) : jump;
    const accent = clamp01((jump - usual) / 6) * 0.3;
    // ほとんど無音の拍（前奏の前など）は数えない。
    const audible = clamp01(((levels[k] ?? -200) + 40) / 15);
    // 跳ねの少ない、音が詰まった曲（音圧が高く明るい）も強く見せる。跳ねと詰まりの大きいほうを取る。
    // 打楽器だけの跳ね：ギターや声で全体の音量が埋まっていても、ドラムが鳴った拍は強く数える。
    const drum = clamp01(
      ((percussion.beats[k] ?? 0) - DRUM_FLOOR_DB) / (DRUM_FULL_DB - DRUM_FLOOR_DB),
    );
    strengths[k] = Math.max(clamp01(punch + accent), drum, DENSE_WEIGHT * density) * audible;
  }
  for (let k = 0; k < count; k++) {
    strengths[k] = (strengths[k] ?? 0) * scale;
  }
  const tempo: TempoMap = {
    period: 60 / best.bpm,
    offset: best.phase / fps,
    // 曲全体の跳ねやすさ。呼吸の山の鋭さに使う（跳ねない曲ほど、なだらかにふくらむ）。
    drive: percentile(strengths, 0.5),
    strengths,
    percussion: { ratio: percussion.ratio, jump: percussion.jump, score: percussion.score },
    downbeat: downbeatOf(strengths),
  };
  return tempo;
}
