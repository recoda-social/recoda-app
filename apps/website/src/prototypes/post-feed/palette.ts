import { tryFn } from "errore";
import { useEffect, useState } from "react";
import { artwork } from "./data";

/** ジャケットから取り出した色。どれも "#rrggbb"。 */
export type Palette = {
  /** 面積がいちばん大きい色 */
  dominant: string;
  /** 鮮やかで互いに離れた色を、目立つ順に 4 つ */
  colors: [string, string, string, string];
  /** 背景いっぱいに塗るために、彩度と明度を持ち上げた色 */
  pop: string;
  /** colors の彩度を持ち上げたもの。モノクロのジャケットでも背景が灰色にならない */
  vivid: [string, string, string, string];
  /** pop の上に載せる文字色 */
  ink: string;
};

const FALLBACK: Palette = {
  dominant: "#2b2b33",
  colors: ["#ff4f8b", "#ffb020", "#3bd4c0", "#6a5cff"],
  vivid: ["#ff4f8b", "#ffb020", "#3bd4c0", "#6a5cff"],
  pop: "#ff4f8b",
  ink: "#111111",
};

type Rgb = [number, number, number];

const hex = ([r, g, b]: Rgb) =>
  "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return [0, 0, l];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn
      ? (gn - bn) / d + (gn < bn ? 6 : 0)
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): Rgb {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

const luminance = ([r, g, b]: Rgb) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function loadImage(src: string) {
  return new Promise<HTMLImageElement | Error>((resolve) => {
    const img = new Image();
    // mzstatic は Access-Control-Allow-Origin: * を返すので、canvas が汚れない。
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(new Error("artwork failed to load: " + src));
    img.src = src;
  });
}

// ---- MMCQ（Modified Median Cut Quantization） ----
// RGB を各 5 ビットに落としたヒストグラムを作り、色の箱を「画素数が多い箱」→「画素数×体積が大きい箱」の順に
// 中央値で切り分けていく。Leptonica の実装（color-thief / quantize と同じ方式）を素直に書いたもの。
const SIGBITS = 5;
const RSHIFT = 8 - SIGBITS;
const FRACT_BY_POPULATION = 0.75;
const MAX_ITERATIONS = 1000;

const colorIndex = (r: number, g: number, b: number) => (r << (2 * SIGBITS)) + (g << SIGBITS) + b;

type VBox = {
  r1: number;
  r2: number;
  g1: number;
  g2: number;
  b1: number;
  b2: number;
  count: number;
};

function boxCount(box: Omit<VBox, "count">, histo: Uint32Array) {
  let n = 0;
  for (let r = box.r1; r <= box.r2; r++) {
    for (let g = box.g1; g <= box.g2; g++) {
      for (let b = box.b1; b <= box.b2; b++) {
        n += histo[colorIndex(r, g, b)] ?? 0;
      }
    }
  }
  return n;
}

const makeBox = (box: Omit<VBox, "count">, histo: Uint32Array): VBox => ({
  ...box,
  count: boxCount(box, histo),
});
const volume = (b: VBox) => (b.r2 - b.r1 + 1) * (b.g2 - b.g1 + 1) * (b.b2 - b.b1 + 1);

function boxAverage(box: VBox, histo: Uint32Array): Rgb {
  const mult = 1 << RSHIFT;
  let total = 0;
  let rs = 0;
  let gs = 0;
  let bs = 0;
  for (let r = box.r1; r <= box.r2; r++) {
    for (let g = box.g1; g <= box.g2; g++) {
      for (let b = box.b1; b <= box.b2; b++) {
        const h = histo[colorIndex(r, g, b)] ?? 0;
        total += h;
        rs += h * (r + 0.5) * mult;
        gs += h * (g + 0.5) * mult;
        bs += h * (b + 0.5) * mult;
      }
    }
  }
  if (total === 0) {
    return [
      (mult * (box.r1 + box.r2 + 1)) / 2,
      (mult * (box.g1 + box.g2 + 1)) / 2,
      (mult * (box.b1 + box.b2 + 1)) / 2,
    ];
  }
  return [rs / total, gs / total, bs / total];
}

type Axis = "r" | "g" | "b";

/** いちばん長い辺を、画素数の中央で 2 つに切る。切れなければ null。 */
function medianCut(box: VBox, histo: Uint32Array): [VBox, VBox] | null {
  if (box.count <= 1) {
    return null;
  }
  const rw = box.r2 - box.r1;
  const gw = box.g2 - box.g1;
  const bw = box.b2 - box.b1;
  const axis: Axis = rw >= gw && rw >= bw ? "r" : gw >= bw ? "g" : "b";
  const lo = axis === "r" ? box.r1 : axis === "g" ? box.g1 : box.b1;
  const hi = axis === "r" ? box.r2 : axis === "g" ? box.g2 : box.b2;
  if (lo === hi) {
    return null;
  }

  // 軸に沿った累積の画素数
  const partial: Array<number> = [];
  let total = 0;
  for (let i = lo; i <= hi; i++) {
    const slice =
      axis === "r"
        ? { ...box, r1: i, r2: i }
        : axis === "g"
          ? { ...box, g1: i, g2: i }
          : { ...box, b1: i, b2: i };
    total += boxCount(slice, histo);
    partial[i] = total;
  }
  for (let i = lo; i <= hi; i++) {
    if ((partial[i] ?? 0) <= total / 2) {
      continue;
    }
    // 中央値の位置から、広いほうの側へ半分寄せて切る（Leptonica と同じ）。
    const left = i - lo;
    const right = hi - i;
    let cut =
      left <= right
        ? Math.min(hi - 1, Math.floor(i + right / 2))
        : Math.max(lo, Math.floor(i - 1 - left / 2));
    while ((partial[cut] ?? 0) === 0 && cut < hi - 1) {
      cut++;
    }
    const a =
      axis === "r" ? { ...box, r2: cut } : axis === "g" ? { ...box, g2: cut } : { ...box, b2: cut };
    const b =
      axis === "r"
        ? { ...box, r1: cut + 1 }
        : axis === "g"
          ? { ...box, g1: cut + 1 }
          : { ...box, b1: cut + 1 };
    return [makeBox(a, histo), makeBox(b, histo)];
  }
  return null;
}

function splitUntil(
  boxes: Array<VBox>,
  target: number,
  score: (b: VBox) => number,
  histo: Uint32Array,
) {
  let iterations = 0;
  while (boxes.length < target && iterations++ < MAX_ITERATIONS) {
    boxes.sort((a, b) => score(b) - score(a));
    const top = boxes.shift();
    if (!top) {
      break;
    }
    const halves = top.count > 0 ? medianCut(top, histo) : null;
    if (!halves) {
      boxes.push(top);
      if (boxes.every((b) => !medianCut(b, histo))) {
        break;
      }
      continue;
    }
    boxes.push(...halves);
  }
}

/** 画素から maxColors 色以下の代表色を、画素数の多い順に返す。 */
function mmcq(data: Uint8ClampedArray, maxColors: number): Array<{ rgb: Rgb; count: number }> {
  const histo = new Uint32Array(1 << (3 * SIGBITS));
  let rmin = 255,
    rmax = 0,
    gmin = 255,
    gmax = 0,
    bmin = 255,
    bmax = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 255) < 125) {
      continue;
    }
    const r = (data[i] ?? 0) >> RSHIFT;
    const g = (data[i + 1] ?? 0) >> RSHIFT;
    const b = (data[i + 2] ?? 0) >> RSHIFT;
    histo[colorIndex(r, g, b)] = (histo[colorIndex(r, g, b)] ?? 0) + 1;
    rmin = Math.min(rmin, r);
    rmax = Math.max(rmax, r);
    gmin = Math.min(gmin, g);
    gmax = Math.max(gmax, g);
    bmin = Math.min(bmin, b);
    bmax = Math.max(bmax, b);
  }
  const boxes = [makeBox({ r1: rmin, r2: rmax, g1: gmin, g2: gmax, b1: bmin, b2: bmax }, histo)];
  splitUntil(boxes, Math.ceil(FRACT_BY_POPULATION * maxColors), (b) => b.count, histo);
  splitUntil(boxes, maxColors, (b) => b.count * volume(b), histo);
  return boxes
    .flatMap((b) => (b.count > 0 ? [{ rgb: boxAverage(b, histo), count: b.count }] : []))
    .sort((a, b) => b.count - a.count);
}

function quantize(data: Uint8ClampedArray): Palette {
  const swatches = mmcq(data, 10).map(({ rgb, count }) => {
    const [, s, l] = toHsl(rgb);
    // 鮮やかさと面積の両方を見る。真っ黒・真っ白に近い色は下げる。
    const lightnessFit = 1 - Math.abs(l - 0.5) * 1.6;
    return { rgb, count, vivid: Math.sqrt(count) * (0.15 + s) ** 2 * Math.max(0.05, lightnessFit) };
  });
  const dominant = swatches[0]?.rgb ?? [43, 43, 51];
  const picked: Array<Rgb> = [];
  for (const sw of [...swatches].sort((a, b) => b.vivid - a.vivid)) {
    if (picked.every((p) => distance(p, sw.rgb) > 60)) {
      picked.push(sw.rgb);
    }
    if (picked.length === 4) {
      break;
    }
  }
  // 色数の少ないジャケットは、取り出した色をくり返して 4 色にする。ジャケットにない色は足さない。
  const first = picked[0] ?? dominant;
  const found = picked.length;
  for (let k = 0; picked.length < 4; k++) {
    picked.push(picked[k % Math.max(1, found)] ?? first);
  }
  const [h, s, l] = toHsl(first);
  const pop = fromHsl(h, Math.max(0.7, s), Math.min(0.62, Math.max(0.5, l)));
  return {
    dominant: hex(dominant),
    colors: [
      hex(picked[0] ?? first),
      hex(picked[1] ?? first),
      hex(picked[2] ?? first),
      hex(picked[3] ?? first),
    ],
    vivid: [boost(picked, 0), boost(picked, 1), boost(picked, 2), boost(picked, 3)],
    pop: hex(pop),
    ink: luminance(pop) > 0.55 ? "#111111" : "#ffffff",
  };
}

/**
 * 彩度と明度を、背景に塗って映える範囲まで持ち上げる。
 * ほぼ無彩色（彩度 0.12 未満）の色は、色相を持たないので彩度を上げない。灰色は灰色のまま、明度だけそろえる。
 */
function boost(picked: ReadonlyArray<Rgb>, i: number) {
  const [h, s, l] = toHsl(picked[i] ?? [128, 128, 128]);
  const saturation = s < 0.12 ? s : Math.max(0.65, s);
  return hex(fromHsl(h, saturation, Math.min(0.6, Math.max(0.45, l))));
}

const cache = new Map<string, Promise<Palette>>();

function extractPalette(template: string): Promise<Palette> {
  const cached = cache.get(template);
  if (cached) {
    return cached;
  }
  const job = loadImage(artwork(template, 64)).then((img) => {
    if (img instanceof Error) {
      return FALLBACK;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return FALLBACK;
    }
    ctx.drawImage(img, 0, 0, 48, 48);
    const pixels = tryFn(() => ctx.getImageData(0, 0, 48, 48).data);
    return pixels instanceof Error ? FALLBACK : quantize(pixels);
  });
  cache.set(template, job);
  return job;
}

/** 渡したジャケットすべての色を取り出す。取り出し終わるまでは FALLBACK を返す。 */
export function usePalettes(templates: ReadonlyArray<string>) {
  const [palettes, setPalettes] = useState<Record<string, Palette>>({});
  const key = templates.join("|");
  useEffect(() => {
    let alive = true;
    for (const t of key.split("|")) {
      void extractPalette(t).then((p) => {
        if (alive) {
          setPalettes((prev) => ({ ...prev, [t]: p }));
        }
      });
    }
    return () => {
      alive = false;
    };
  }, [key]);
  return (template: string) => palettes[template] ?? FALLBACK;
}
