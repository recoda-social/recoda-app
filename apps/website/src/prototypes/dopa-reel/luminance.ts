import { createTaggedError } from "errore";

class LuminanceError extends createTaggedError({
  name: "LuminanceError",
  message: "ジャケットの明るさを測れない",
}) {}

/** ジャケットの明るさの分布。どれも 0（黒）〜1（白）。 */
export type Tone = {
  /** 暗いほうから 10% の明るさ */
  p10: number;
  /** 明るさの中央値 */
  p50: number;
  /** 暗いほうから 90% の明るさ */
  p90: number;
  /** 12×12 に縮めたときの明るさのばらつき（標準偏差）。ぼかしても残る形の大きさを表す。小さいほどのっぺりしている。 */
  coarse: number;
};

const cache = new Map<string, Tone>();

function luma(data: Uint8ClampedArray, i: number) {
  return (0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0)) / 255;
}

function draw(img: HTMLImageElement, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) {
    return new LuminanceError();
  }
  g.drawImage(img, 0, 0, size, size);
  const data = g.getImageData(0, 0, size, size).data;
  return Float32Array.from({ length: size * size }, (_, k) => luma(data, k * 4));
}

/** ジャケットの明るさの分布を測る。 */
export async function measureTone(src: string) {
  const known = cache.get(src);
  if (known) {
    return known;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  const decoded = await img
    .decode()
    .catch((error: unknown) => new LuminanceError({ cause: error }));
  if (decoded instanceof Error) {
    return decoded;
  }
  const fine = draw(img, 48);
  const coarse = draw(img, 12);
  if (fine instanceof Error) {
    return fine;
  }
  if (coarse instanceof Error) {
    return coarse;
  }
  const sorted = [...fine].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
  const mean = coarse.reduce((sum, v) => sum + v, 0) / coarse.length;
  const spread = Math.sqrt(coarse.reduce((sum, v) => sum + (v - mean) ** 2, 0) / coarse.length);
  const tone: Tone = { p10: at(0.1), p50: at(0.5), p90: at(0.9), coarse: spread };
  cache.set(src, tone);
  return tone;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 暗いところをこの明るさまで沈める。 */
const SHADOW = 0.04;
/** 明るいところをこの明るさまで持ち上げる。 */
const HIGHLIGHT = 0.9;

/**
 * ジャケットをぼかした光を、どのジャケットでも「暗い地に明るい形が浮かぶ」見え方へ揃える補正。
 * 黒地に白い形のジャケット（KILLA など）は、そのままで光の形がくっきり残り、きれいに見える。
 * 逆に、一色の面が広いジャケットは、ぼかすと面がそのまま光の幕になり、まぶしく見える。
 *
 * 1. 伸ばす：暗いほうから 10% の明るさを SHADOW へ、90% を HIGHLIGHT へ移す brightness と contrast を解く。
 *    白が主体でも、その中の形は暗く沈み、形として残る。
 * 2. 白を抑える：明るさの中央値が 0.6 を超えるほど、光全体を薄くする（最大で半分）。
 * 3. 幕を抑える：ぼかしても形が残らないジャケットほど、大きくぼかした残像と後ろの光を薄くする。
 */
export function toneFor(tone: Tone) {
  const span = Math.max(0.02, tone.p90 - tone.p10);
  const product = (HIGHLIGHT - SHADOW) / span;
  let contrast = 2 * (tone.p10 * product + (0.5 - SHADOW));
  let brightness = product / contrast;
  if (contrast > 3.5) {
    // 明るさの幅が狭すぎる（ほぼ一色）。伸ばしきれないので、真ん中の明るさを中間に置く。
    contrast = 3.5;
    brightness = (0.5 - 0.03 / contrast) / Math.max(0.05, (tone.p10 + tone.p90) / 2);
  } else if (contrast < 1) {
    // もともと幅が広い（黒地に白など）。いちばん明るいところだけ合わせる。
    contrast = 1;
    brightness = HIGHLIGHT / Math.max(0.05, tone.p90);
  }
  brightness = clamp(brightness, 0.3, 2.5);
  const white = clamp((tone.p50 - 0.6) / 0.35, 0, 1);
  const flat = 1 - clamp((tone.coarse - 0.08) / 0.2, 0, 1);
  return {
    filter: `brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(2)})`,
    opacity: 1 - 0.5 * white,
    haze: 1 - 0.7 * flat,
  };
}

/** 主な色を黒にした残像用の画像と、その画像が光る量。 */
type Keyed = {
  url: string;
  /**
   * 残る光の量：各画素の「残した割合 × 明るさ」の平均（0〜1）。
   * 黒い地で形だけが光る KILLA は小さく、街並みがそのまま残るジャケットは大きい。
   */
  energy: number;
  /**
   * 光の偏りをならした画像。残像用の画像を上下・左右・斜めに 8 通りに返して重ね、平均したもの。
   * 光が片側だけにあるジャケット（幕が上がる）や一部だけのジャケット（街並みの人物）でも、
   * ジャケットの周りの全方向に同じくらい光が出る。
   */
  balanced: string;
};

const keyed = new Map<string, Keyed>();
/** 確かめる用：ジャケットごとに選んだ、くり抜く四角の一辺（全体の何割か）。 */
const lastInner = new Map<string, number>();

/** 主な色を探すときに試す、中央をくり抜く四角の一辺（全体に対する割合）。 */
const INNER_CANDIDATES = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75];
/** 主な色に「近い」とみなす距離（RGB の距離を 0〜1 にしたもの）。 */
const NEAR = 0.12;

type Rgb = { r: number; g: number; b: number };

function distance(data: Uint8ClampedArray, i: number, c: Rgb) {
  return (
    Math.hypot((data[i] ?? 0) - c.r, (data[i + 1] ?? 0) - c.g, (data[i + 2] ?? 0) - c.b) / 441.7
  );
}

/**
 * 主な色（地の色）を、中央の四角をくり抜いた外側の帯から測る。主題はたいてい中央にあるため。
 * くり抜く大きさは、次の「分離度」が最大になるものを選ぶ（大津の二値化と同じ考え方を、場所に当てたもの）。
 *   分離度 = 純度 × 区別
 *   純度：外側の帯のうち、帯でいちばん多い色に近い画素の割合。四角が小さすぎると、帯に主題が入って下がる。
 *   区別：中央の四角のうち、その色から離れた画素の割合。四角が大きすぎると、四角に地が入って下がる。
 * 帯が地だけを、四角が主題だけを含むときに最大になる。
 */
function mainColor(data: Uint8ClampedArray, size: number) {
  let best = { score: -1, inner: 0.5, color: { r: 0, g: 0, b: 0 } };
  for (const inner of INNER_CANDIDATES) {
    const lo = Math.round((size * (1 - inner)) / 2);
    const hi = size - lo;
    const inside = (x: number, y: number) => x >= lo && x < hi && y >= lo && y < hi;
    // 帯の色を 16 段に丸めて数え、いちばん多い箱の平均を帯の色にする。
    const boxes = new Map<number, { n: number; r: number; g: number; b: number }>();
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (inside(x, y)) {
          continue;
        }
        const i = (y * size + x) * 4;
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        const box = boxes.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        box.n += 1;
        box.r += r;
        box.g += g;
        box.b += b;
        boxes.set(key, box);
      }
    }
    // 箱の境目でグラデーション（空など）が割れないよう、多い箱の上位 8 つを候補にし、
    // 帯の中でその色に「近い」画素がいちばん多い候補を帯の色にする。
    const candidates = [...boxes.values()]
      .sort((p, q) => q.n - p.n)
      .slice(0, 8)
      .map((box) => ({ r: box.r / box.n, g: box.g / box.n, b: box.b / box.n }));
    let color = candidates[0] ?? { r: 0, g: 0, b: 0 };
    let most = -1;
    for (const candidate of candidates) {
      let n = 0;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!inside(x, y) && distance(data, (y * size + x) * 4, candidate) <= NEAR) {
            n += 1;
          }
        }
      }
      if (n > most) {
        most = n;
        color = candidate;
      }
    }
    let bandNear = 0;
    let bandAll = 0;
    let coreFar = 0;
    let coreAll = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const near = distance(data, (y * size + x) * 4, color) <= NEAR;
        if (inside(x, y)) {
          coreAll += 1;
          coreFar += near ? 0 : 1;
        } else {
          bandAll += 1;
          bandNear += near ? 1 : 0;
        }
      }
    }
    const score = (bandNear / Math.max(1, bandAll)) * (coreFar / Math.max(1, coreAll));
    if (score > best.score) {
      best = { score, inner, color };
    }
  }
  return best;
}

/**
 * 残像用に、ジャケットで面積がいちばん大きい色を黒に置き換えた画像を作る（data URL）。
 * 黒い地に明るい形がある KILLA のようなジャケットは、残像を重ねると形だけが光り、きれいに見える。
 * どのジャケットも同じ見え方になるよう、主な色を黒へ落とし、それ以外の形だけを残す。
 * 主な色からの距離で、なめらかに黒へ落とす（境目をくっきりさせない）。
 */
export async function keyOutMain(src: string) {
  const known = keyed.get(src);
  if (known) {
    return known;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  const decoded = await img
    .decode()
    .catch((error: unknown) => new LuminanceError({ cause: error }));
  if (decoded instanceof Error) {
    return decoded;
  }
  const size = 100;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) {
    return new LuminanceError();
  }
  g.drawImage(img, 0, 0, size, size);
  const image = g.getImageData(0, 0, size, size);
  const data = image.data;
  const { color, inner } = mainColor(data, size);
  const mr = color.r;
  const mg = color.g;
  const mb = color.b;
  lastInner.set(src, inner);
  const n = size * size;
  // 1. 各画素の「目立ち」を測る。
  //    主な色から離れているほど、明るいほど、周りより明るいほど目立つ。
  //    黒い地に白い形（KILLA）では形だけが、街並みの写真では白い人物や灯り・明るい壁の縁が上位に来る。
  const luma = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    luma[k] =
      (0.299 * (data[k * 4] ?? 0) +
        0.587 * (data[k * 4 + 1] ?? 0) +
        0.114 * (data[k * 4 + 2] ?? 0)) /
      255;
  }
  const local = boxBlur(luma, size, LOCAL_RADIUS);
  const salience = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const i = k * 4;
    const d =
      Math.hypot((data[i] ?? 0) - mr, (data[i + 1] ?? 0) - mg, (data[i + 2] ?? 0) - mb) / 441.7;
    const l = luma[k] ?? 0;
    salience[k] =
      Math.min(1, d / KEY_FAR) * (0.35 + 0.65 * l) + Math.max(0, l - (local[k] ?? 0)) * 2;
  }
  // 2. どのジャケットでも、残る面積を同じにする。
  //    目立ちの上位 LIGHT_AREA だけを残すしきい値を、ジャケットごとに求める。
  //    しきい値の前後はなめらかにつなぎ、境目をくっきりさせない。
  const sorted = Float32Array.from(salience).sort();
  const at = (q: number) => sorted[Math.min(n - 1, Math.floor(n * q))] ?? 0;
  const lo = at(1 - LIGHT_AREA - RAMP / 2);
  const hi = Math.max(lo + 0.01, at(1 - LIGHT_AREA + RAMP / 2));
  const keeps = new Float32Array(n);
  let keptLight = 0;
  let keptArea = 0;
  for (let k = 0; k < n; k++) {
    const t = Math.max(0, Math.min(1, ((salience[k] ?? 0) - lo) / (hi - lo)));
    const keep = t * t * (3 - 2 * t);
    keeps[k] = keep;
    keptLight += keep * (luma[k] ?? 0);
    keptArea += keep;
  }
  // 3. 残した部分の明るさを揃える（露出合わせ）。
  //    暗いジャケット（幕が上がる）は残した部分も暗く、重ねてもほとんど光らない。
  //    残した部分の平均の明るさが KEPT_LIGHT になるよう、明るさを最大 EXPOSURE_MAX 倍まで持ち上げる。
  //    すでに明るいジャケットは暗くしない（倍率は 1 以上）。
  const mean = keptLight / Math.max(1, keptArea);
  const exposure = Math.max(1, Math.min(EXPOSURE_MAX, KEPT_LIGHT / Math.max(0.02, mean)));
  let energy = 0;
  for (let k = 0; k < n; k++) {
    const i = k * 4;
    const keep = (keeps[k] ?? 0) * exposure;
    data[i] = Math.min(255, (data[i] ?? 0) * keep);
    data[i + 1] = Math.min(255, (data[i + 1] ?? 0) * keep);
    data[i + 2] = Math.min(255, (data[i + 2] ?? 0) * keep);
    energy += Math.min(1, keep * (luma[k] ?? 0));
  }
  g.putImageData(image, 0, 0);
  const balanced = balance(canvas, size);
  const result: Keyed = {
    url: canvas.toDataURL("image/png"),
    energy: energy / n,
    balanced: balanced instanceof Error ? canvas.toDataURL("image/png") : balanced,
  };
  keyed.set(src, result);
  return result;
}

/** 主な色からの距離がこれ以上なら、色の違いでは十分に目立つとみなす。 */
const KEY_FAR = 0.3;
/** 残す面積（ジャケット全体に対する割合）。どのジャケットでもこの面積だけが光る。 */
const LIGHT_AREA = 0.2;
/** しきい値の前後でなめらかにつなぐ幅（面積の割合）。 */
const RAMP = 0.1;
/** 「周りより明るい」を測るときの周りの半径（100px 四方の画像での画素数）。 */
const LOCAL_RADIUS = 8;
/** 残した部分の平均の明るさの目標。 */
const KEPT_LIGHT = 0.7;
/** 露出合わせで明るさを持ち上げる上限の倍率。 */
const EXPOSURE_MAX = 4;

/** 正方形の画像を半径 r の箱でぼかす（積分画像を使う）。 */
function boxBlur(values: Float32Array, size: number, r: number) {
  const sum = new Float64Array((size + 1) * (size + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      sum[(y + 1) * (size + 1) + x + 1] =
        (values[y * size + x] ?? 0) +
        (sum[y * (size + 1) + x + 1] ?? 0) +
        (sum[(y + 1) * (size + 1) + x] ?? 0) -
        (sum[y * (size + 1) + x] ?? 0);
    }
  }
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(size, x + r + 1);
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(size, y + r + 1);
      const total =
        (sum[y1 * (size + 1) + x1] ?? 0) -
        (sum[y0 * (size + 1) + x1] ?? 0) -
        (sum[y1 * (size + 1) + x0] ?? 0) +
        (sum[y0 * (size + 1) + x0] ?? 0);
      out[y * size + x] = total / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** 8 通りの向き（回転 4 つ × 裏返し 2 つ）。 */
const DIHEDRAL: Array<[number, number]> = [
  [0, 1],
  [90, 1],
  [180, 1],
  [270, 1],
  [0, -1],
  [90, -1],
  [180, -1],
  [270, -1],
];

/**
 * 光の偏りをならす。8 通りの向きで重ねて平均すると、光の量はそのままで、どの向きにも同じだけ広がる。
 * 平均すると光が薄まるので、明るいほうから 5% の明るさが BALANCED_PEAK になるよう持ち上げる（最大 4 倍）。
 */
function balance(source: HTMLCanvasElement, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) {
    return new LuminanceError();
  }
  g.globalCompositeOperation = "lighter";
  g.globalAlpha = 1 / DIHEDRAL.length;
  for (const [deg, flip] of DIHEDRAL) {
    g.setTransform(1, 0, 0, 1, size / 2, size / 2);
    g.rotate((deg * Math.PI) / 180);
    g.scale(flip, 1);
    g.drawImage(source, -size / 2, -size / 2);
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const image = g.getImageData(0, 0, size, size);
  const data = image.data;
  const lumas = Float32Array.from({ length: size * size }, (_, k) => luma(data, k * 4)).sort();
  const peak = lumas[Math.floor(lumas.length * 0.95)] ?? 0;
  const lift = Math.max(1, Math.min(4, BALANCED_PEAK / Math.max(0.02, peak)));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, (data[i] ?? 0) * lift);
    data[i + 1] = Math.min(255, (data[i + 1] ?? 0) * lift);
    data[i + 2] = Math.min(255, (data[i + 2] ?? 0) * lift);
    data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** ならした画像の、明るいほうから 5% の明るさの目標。 */
const BALANCED_PEAK = 0.75;
