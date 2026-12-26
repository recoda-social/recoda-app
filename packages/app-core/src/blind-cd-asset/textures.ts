import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  UnsignedByteType,
} from "three";
import type { BlindCdCanvas2D } from "./canvas.ts";
import { PREMIUM_CD_CASE_DIMS } from "./case-geometry.ts";
import type { BlindCDProps } from "./props.ts";

/** 各テクスチャのキャンバスの大きさ（px）。Web の CanvasTexture と同じ解像度で描く。 */
export const BLIND_CD_TEXTURE_SIZES = {
  envelopeFront: { width: 1024, height: 1060 },
  envelopeBack: { width: 1024, height: 1024 },
  sealSticker: { width: 256, height: 512 },
  matrixBarcode: { width: 512, height: 512 },
  hypeSticker: { width: 768, height: 420 },
  obiFront: { width: 256, height: 2048 },
  obiSpine: { width: 128, height: 1024 },
  obiBack: { width: 256, height: 1024 },
  jacketCover: { width: 1024, height: 1024 },
  backInlay: { width: 1024, height: 900 },
  spine: { width: 128, height: 1024 },
  linerNotes: { width: 1024, height: 1024 },
  cdLabel: { width: 1024, height: 1024 },
  frontCover: { width: 1024, height: 1024 },
  playerBack: { width: 1024, height: 1024 },
  playerOled: { width: 512, height: 128 },
} satisfies Record<string, { width: number; height: number }>;

function drawBarcode<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  x: number,
  y: number,
  width: number,
  height: number,
  digits: string,
  darkColor = "#1c1817",
): void {
  ctx.fillStyle = darkColor;
  let seed = 0;
  for (let i = 0; i < digits.length; i++) {
    seed = (seed * 31 + digits.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
  let cx = x;
  const endX = x + width;
  ctx.fillRect(cx, y, 2.5, height + 6);
  cx += 5;
  ctx.fillRect(cx, y, 2.5, height + 6);
  cx += 6;
  while (cx < endX - 14) {
    const barW = 1.6 + Math.floor(nextRand() * 3.6);
    const gapW = 1.8 + Math.floor(nextRand() * 3.4);
    if (cx + barW < endX - 12) {
      ctx.fillRect(cx, y, barW, height);
    }
    cx += barW + gapW;
  }
  ctx.fillRect(endX - 9, y, 2.5, height + 6);
  ctx.fillRect(endX - 4, y, 2.5, height + 6);

  ctx.font = "500 13px monospace";
  ctx.textAlign = "center";
  ctx.fillText(digits, x + width / 2, y + height + 16);
  ctx.textAlign = "left";
}

function wrapJapaneseText<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  text: string,
  maxWidth: number,
): Array<string> {
  const lines: Array<string> = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line += ch;
      }
    }
    if (line.length > 0) {
      lines.push(line);
    }
  }
  return lines;
}

/** 封筒の前面：クラフト紙の上に感想を書いた白地シール、バーコード、再生時間のバッジを描く。 */
export function drawEnvelopeFront<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  baseImage: TImage | null,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.envelopeFront;
  if (baseImage) {
    ctx.drawImage(baseImage, 0, 0, width, height);
  } else {
    ctx.fillStyle = "#5c3638";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#f4f3eb";
    ctx.fillRect(216, 208, 622, 686);
  }

  // 一回り大きい白地シールをクラフト紙の上に重ね、上下余白を詰めて文字を統一サイズで大きく見せる
  const sx = 128;
  const sy = 148;
  const sw = 768;
  const sh = 784;
  ctx.save();
  ctx.shadowColor = "rgba(20, 8, 8, 0.32)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#f5f4ee";
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();

  ctx.fillStyle = "#090707";
  ctx.font = '700 44px Georgia, "Times New Roman", serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(props.catalogNo || "No. 0001", sx + 34, sy + 24);

  // 全カード共通の統一フォントサイズ（40px / 行送り 56px）：最大 140 文字が 9〜10 行で綺麗に収まる
  const maxTextW = sw - 68;
  const bodyTop = sy + 86;
  const bodyAreaH = sh - 172;
  const fontSize = 40;
  const lineH = 56;

  ctx.fillStyle = "#070505";
  ctx.font = `600 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
  const maxVisibleLines = Math.max(1, Math.floor(bodyAreaH / lineH));
  const reviewLines = wrapJapaneseText(ctx, props.review, maxTextW).slice(0, maxVisibleLines);
  const blockH = reviewLines.length * lineH;
  const startY = bodyTop + Math.max(0, (bodyAreaH - blockH) * 0.35);
  reviewLines.forEach((line, idx) => {
    ctx.fillText(line, sx + 34, startY + idx * lineH);
  });

  drawBarcode(
    ctx,
    sx + 34,
    sy + sh - 76,
    212,
    38,
    props.barcodeDigits || "4988001024809",
    "#090707",
  );

  const badgeW = 240;
  const badgeH = 46;
  const bx = sx + sw - badgeW - 34;
  const by = sy + sh - 74;
  ctx.fillStyle = "#110e0e";
  ctx.fillRect(bx, by, badgeW, badgeH);
  ctx.fillStyle = "#f6f2ea";
  ctx.font = '600 23px "Inter", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${props.duration || "04:00"} (TRACK)`, bx + badgeW / 2, by + badgeH / 2 + 1);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

/** 封筒の背面：紙の斑点、折り目、背面の案内文を描く。 */
export function drawEnvelopeBack<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  ctx.fillStyle = "#5c3638";
  ctx.fillRect(0, 0, 1024, 1024);

  // 紙の細かな斑点は 2 色にまとめて描画し、Skia（モバイル）での描画コール数を抑える
  let seed = 1_234_567;
  const rand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
  ctx.fillStyle = "rgba(255, 240, 225, 0.035)";
  for (let i = 0; i < 140; i++) {
    ctx.fillRect(rand() * 1024, rand() * 1024, 3 + rand() * 5, 3 + rand() * 5);
  }
  ctx.fillStyle = "rgba(18, 7, 7, 0.04)";
  for (let i = 0; i < 140; i++) {
    ctx.fillRect(rand() * 1024, rand() * 1024, 3 + rand() * 5, 3 + rand() * 5);
  }

  ctx.fillStyle = "rgba(22, 9, 9, 0.14)";
  ctx.fillRect(0, 0, 1024, 155);
  ctx.strokeStyle = "rgba(20, 8, 8, 0.35)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 155);
  ctx.lineTo(1024, 155);
  ctx.stroke();

  ctx.fillStyle = "rgba(18, 7, 7, 0.08)";
  ctx.fillRect(496, 155, 32, 869);
  ctx.strokeStyle = "rgba(20, 8, 8, 0.25)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(512, 155);
  ctx.lineTo(512, 1024);
  ctx.stroke();

  ctx.fillStyle = "rgba(225, 206, 178, 0.28)";
  ctx.font = "500 16px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("— FOLDED PAPER SLEEVE —", 512, 120);

  ctx.fillStyle = "rgba(225, 206, 178, 0.65)";
  ctx.font = "500 22px serif";
  ctx.fillText(`BLIND TRACK ARCHIVE  —  ${props.catalogNo || "No. 0248"}`, 512, 875);
  ctx.font = "400 15px sans-serif";
  ctx.fillStyle = "rgba(225, 206, 178, 0.45)";
  ctx.fillText("OPEN FROM TOP EDGE TO REVEAL TRACK & ARTWORK", 512, 916);
}

/** 封筒の上端に貼った封緘シール（前面の SEALED と、上下を返した背面の管理番号）を描く。 */
export function drawSealSticker<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  ctx.fillStyle = "#f2eadb";
  ctx.fillRect(0, 0, 256, 512);

  let seed = 7_654_321;
  const rand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
  ctx.fillStyle = "rgba(130, 95, 72, 0.05)";
  for (let i = 0; i < 45; i++) {
    ctx.fillRect(rand() * 256, rand() * 512, 2 + rand() * 4, 2 + rand() * 4);
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
  for (let i = 0; i < 45; i++) {
    ctx.fillRect(rand() * 256, rand() * 512, 2 + rand() * 4, 2 + rand() * 4);
  }

  ctx.strokeStyle = "#6b4240";
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 10, 232, 492);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 18, 216, 476);

  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = "rgba(107, 66, 64, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 256);
  ctx.lineTo(240, 256);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#4a2829";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 34px serif";
  ctx.fillText("SEALED", 128, 355);
  ctx.font = "600 17px sans-serif";
  ctx.fillStyle = "#7b504e";
  ctx.fillText("▲ PEEL TO OPEN", 128, 408);

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(Math.PI);
  ctx.fillStyle = "#4a2829";
  ctx.font = "600 28px serif";
  ctx.fillText(props.catalogNo || "No. 0248", 0, -22);
  ctx.font = "500 16px sans-serif";
  ctx.fillStyle = "#7b504e";
  ctx.fillText("BLIND TRACK", 0, 22);
  ctx.restore();
}

type PaperGrainTextures = {
  normalMap: DataTexture;
  roughnessMap: DataTexture;
};

let cachedPaperGrain: PaperGrainTextures | null = null;

function createTilingTexture(data: Uint8Array, size: number): DataTexture {
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 紙の微細なパルプ繊維とザラつきを物理再現するタイリング用 normalMap / roughnessMap を生成（1 回だけキャッシュ）。
 * チルト時に斜め光が紙表面のマイクロ凹凸を拾い、視覚的にも触覚感が伝わる。
 * DOM のキャンバスを使わずにピクセルを直接作るので、Web とモバイルで同じテクスチャになる。
 * 行は CanvasTexture（flipY）と同じ向きになるよう、キャンバスの上端の行をテクスチャの上端（v = 1）に置く。
 */
export function getPaperGrainTextures(): PaperGrainTextures {
  if (cachedPaperGrain) {
    return cachedPaperGrain;
  }
  const size = 256;
  const height = new Float32Array(size * size);

  let seed = 0x51_a7_39_f1;
  const rand = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 0xff_ff_ff_ff;
  };
  const at = (buffer: Float32Array, x: number, y: number) => buffer[y * size + x] ?? 0;

  for (let i = 0; i < height.length; i++) {
    height[i] = (rand() - 0.5) * 0.55;
  }

  // ランダムな向きの極細紙繊維（タイル端でラップして継ぎ目をなくす）
  for (let f = 0; f < 420; f++) {
    let x = rand() * size;
    let y = rand() * size;
    const angle = rand() * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const len = 5 + Math.floor(rand() * 14);
    const amp = (rand() > 0.45 ? 1 : -1) * (0.22 + rand() * 0.25);
    for (let s = 0; s < len; s++) {
      const ix = ((Math.floor(x) % size) + size) % size;
      const iy = ((Math.floor(y) % size) + size) % size;
      height[iy * size + ix] = Math.max(-1, Math.min(1, at(height, ix, iy) + amp));
      x += dx;
      y += dy;
    }
  }

  const smooth = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      smooth[y * size + x] =
        at(height, x, y) * 0.44 +
        (at(height, xm, y) + at(height, xp, y) + at(height, x, ym) + at(height, x, yp)) * 0.11 +
        (at(height, xm, ym) + at(height, xp, ym) + at(height, xm, yp) + at(height, xp, yp)) * 0.03;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    // キャンバスの y 行目は、上下を返したテクスチャの size - 1 - y 行目に当たる
    const row = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (at(smooth, xp, y) - at(smooth, xm, y)) * strength;
      const dy = (at(smooth, x, yp) - at(smooth, x, ym)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (row * size + x) * 4;

      normalData[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const rVal = Math.round(Math.max(214, Math.min(255, 236 - at(smooth, x, y) * 26)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  cachedPaperGrain = {
    normalMap: createTilingTexture(normalData, size),
    roughnessMap: createTilingTexture(roughData, size),
  };
  return cachedPaperGrain;
}

const VERTICAL_ROTATE_CHARS = new Set([
  "ー",
  "―",
  "—",
  "-",
  "−",
  "〜",
  "~",
  "（",
  "）",
  "(",
  ")",
  "「",
  "」",
  "『",
  "』",
]);

function drawVerticalText<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  text: string,
  x: number,
  yStart: number,
  lineStep: number,
  maxH: number,
): void {
  const chars = Array.from(text);
  let cy = yStart;
  for (const ch of chars) {
    if (cy - yStart > maxH) {
      break;
    }
    ctx.save();
    ctx.translate(x, cy);
    if (VERTICAL_ROTATE_CHARS.has(ch)) {
      ctx.rotate(Math.PI / 2);
    }
    ctx.fillText(ch, 0, 0);
    ctx.restore();
    cy += lineStep;
  }
}

function drawRoundedRectPath<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  ctx.lineTo(x + w, y + h - r);
  ctx.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  ctx.lineTo(x + r, y + h);
  ctx.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + r);
  ctx.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
}

/** CD 裏面の内周リングに刻まれたマトリクスバーコード（512×512）を描く。 */
export function drawMatrixBarcode<TImage>(ctx: BlindCdCanvas2D<TImage>): void {
  const size = BLIND_CD_TEXTURE_SIZES.matrixBarcode.width;
  const cx = size / 2;
  const cy = size / 2;
  const rBarIn =
    ((PREMIUM_CD_CASE_DIMS.CD_R_CLAMP + 0.032) / PREMIUM_CD_CASE_DIMS.CD_R_OUTER) * (size / 2);
  const rBarOut =
    ((PREMIUM_CD_CASE_DIMS.CD_R_MIRROR - 0.024) / PREMIUM_CD_CASE_DIMS.CD_R_OUTER) * (size / 2);

  let seed = 4_182_026;
  const rand = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };

  ctx.strokeStyle = "rgba(16, 18, 24, 0.90)";
  for (let i = 0; i < 180; i++) {
    const ang = -0.35 + (i / 180) * Math.PI * 1.18;
    if (rand() < 0.32) {
      continue;
    }
    ctx.lineWidth = rand() > 0.45 ? 0.8 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rBarIn, cy + Math.sin(ang) * rBarIn);
    ctx.lineTo(cx + Math.cos(ang) * rBarOut, cy + Math.sin(ang) * rBarOut);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(20, 24, 32, 0.50)";
  ctx.lineWidth = 1.0;
  for (const rr of [rBarIn - 2, rBarOut + 2]) {
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 透明ケース前面に貼るハイプステッカー（768×420）を描く。 */
export function drawHypeSticker<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.hypeSticker;
  const pad = 18;
  const rw = width - pad * 2;
  const rh = height - pad * 2;
  const r = 22;

  ctx.save();
  ctx.shadowColor = "rgba(15, 20, 30, 0.24)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = "#f8f6f0";
  drawRoundedRectPath(ctx, pad, pad, rw, rh, r);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = "rgba(20, 22, 28, 0.16)";
  ctx.lineWidth = 2;
  ctx.strokeRect(pad + 18, pad + 18, rw - 36, rh - 36);

  ctx.fillStyle = "#181a20";
  ctx.fillRect(pad + 36, pad + 38, 178, 30);
  ctx.fillStyle = "#f8f6f0";
  ctx.font = "700 16px Inter, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("BLIND CD EDITION", pad + 48, pad + 54);

  ctx.fillStyle = "rgba(24, 26, 32, 0.48)";
  ctx.font = "600 16px monospace";
  ctx.textAlign = "right";
  ctx.fillText("STEREO / 44.1kHz", pad + rw - 36, pad + 54);
  ctx.textAlign = "left";

  const tStr = props.title || "Untitled Track";
  let titleSize = 54;
  ctx.font = `700 ${titleSize}px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif`;
  while (ctx.measureText(tStr).width > rw - 76 && titleSize > 28) {
    titleSize -= 3;
    ctx.font = `700 ${titleSize}px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif`;
  }
  ctx.fillStyle = "#14161b";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(tStr, pad + 36, pad + 178);

  ctx.fillStyle = "#c84b31";
  ctx.fillRect(pad + 36, pad + 206, 54, 4);
  ctx.fillStyle = "rgba(20, 22, 28, 0.14)";
  ctx.fillRect(pad + 98, pad + 207, rw - 134, 2);

  const aStr = props.artist || "Unknown Artist";
  let artSize = 32;
  ctx.font = `600 ${artSize}px Inter, "Hiragino Sans", sans-serif`;
  while (ctx.measureText(aStr).width > rw - 76 && artSize > 18) {
    artSize -= 2;
    ctx.font = `600 ${artSize}px Inter, "Hiragino Sans", sans-serif`;
  }
  ctx.fillStyle = "#2d313a";
  ctx.fillText(aStr, pad + 36, pad + 266);

  ctx.fillStyle = "rgba(24, 26, 32, 0.50)";
  ctx.font = "500 17px monospace";
  ctx.fillText(
    `CAT. ${props.catalogNo || "No. 0248"}  •  PRESSED IN JAPAN`,
    pad + 36,
    pad + rh - 38,
  );
}

/** Recoda 細帯の前面（256×2048）：アートワーク非干渉の縦書き帯を描く。 */
export function drawObiFront<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.obiFront;

  ctx.fillStyle = "#f6f3ec";
  ctx.fillRect(0, 0, width, height);
  const foldGrad = ctx.createLinearGradient(0, 0, 24, 0);
  foldGrad.addColorStop(0, "rgba(18, 22, 30, 0.16)");
  foldGrad.addColorStop(1, "rgba(18, 22, 30, 0)");
  ctx.fillStyle = foldGrad;
  ctx.fillRect(0, 0, 24, height);

  ctx.fillStyle = "rgba(20, 22, 28, 0.12)";
  ctx.fillRect(width - 3, 0, 3, height);

  ctx.fillStyle = "#171a22";
  ctx.fillRect(0, 0, width, 180);
  ctx.fillStyle = "#f6f3ec";
  ctx.font = "700 54px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(props.brandLabel || "Recoda", width / 2, 70);
  ctx.fillStyle = "#e0b878";
  ctx.font = '600 24px "Hiragino Mincho ProN", serif';
  ctx.fillText("STEREO", width / 2, 134);

  ctx.fillStyle = "#c84b31";
  ctx.fillRect(24, 214, width - 48, 6);

  // 縦 1 列レイアウト：帯幅いっぱいを使って曲名とアーティスト名を大きく見せる
  const tStr = props.title || "Untitled Track";
  const tChars = Array.from(tStr);
  const tLen = Math.max(1, tChars.length);
  const titleAreaTop = 266;
  const titleAreaMaxH = 880;
  const idealTFont = tLen <= 4 ? 148 : tLen <= 6 ? 124 : tLen <= 9 ? 100 : tLen <= 13 ? 80 : 66;
  const tFont = Math.min(idealTFont, Math.floor(titleAreaMaxH / (tLen * 1.12)));
  const tStep = tFont * 1.12;
  ctx.fillStyle = "#14161b";
  ctx.font = `700 ${tFont}px "Hiragino Mincho ProN", "Yu Mincho", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const titleStartY = titleAreaTop + tFont * 0.55;
  drawVerticalText(ctx, tStr, width / 2, titleStartY, tStep, titleAreaMaxH);

  // 曲名とアーティスト名の間の短い区切り線
  const titleEndY = Math.min(
    titleStartY + (tLen - 1) * tStep + tFont * 0.55,
    titleAreaTop + titleAreaMaxH,
  );
  const dividerY = Math.min(titleEndY + 40, 1180);
  ctx.fillStyle = "rgba(20, 22, 28, 0.28)";
  ctx.fillRect(width / 2 - 28, dividerY, 56, 4);

  const artistStartY = dividerY + 46;
  const artistMaxH = Math.max(240, 1700 - artistStartY);
  const aStr = props.artist || "Unknown Artist";
  const isAsciiArtist = /^[\u0020-\u007e]+$/.test(aStr);
  if (isAsciiArtist) {
    const aUpper = aStr.toUpperCase();
    let aFont = 84;
    ctx.font = `700 ${aFont}px Inter, sans-serif`;
    while (ctx.measureText(aUpper).width > artistMaxH && aFont > 38) {
      aFont -= 4;
      ctx.font = `700 ${aFont}px Inter, sans-serif`;
    }
    ctx.save();
    ctx.translate(width / 2, artistStartY);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#2c313c";
    ctx.fillText(aUpper, 0, 0);
    ctx.restore();
  } else {
    const aLen = Math.max(1, Array.from(aStr).length);
    const idealAFont = aLen <= 5 ? 104 : aLen <= 8 ? 82 : aLen <= 12 ? 66 : 54;
    const aFont = Math.min(idealAFont, Math.floor(artistMaxH / (aLen * 1.12)));
    ctx.fillStyle = "#2c313c";
    ctx.font = `600 ${aFont}px "Hiragino Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    drawVerticalText(ctx, aStr, width / 2, artistStartY + aFont * 0.55, aFont * 1.12, artistMaxH);
  }

  ctx.strokeStyle = "rgba(20, 22, 28, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(24, 1736);
  ctx.lineTo(width - 24, 1736);
  ctx.stroke();

  ctx.fillStyle = "#171a22";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 28px Inter, sans-serif";
  ctx.fillText("COMPACT DISC", width / 2, 1794);
  ctx.font = "500 22px monospace";
  ctx.fillStyle = "rgba(23, 26, 34, 0.68)";
  ctx.fillText("DIGITAL AUDIO", width / 2, 1842);
  ctx.fillText(props.catalogNo || "No. 0248", width / 2, 1906);
  ctx.fillStyle = "#171a22";
  ctx.fillRect(0, height - 32, width, 32);
}

/** Recoda 細帯の背表紙（128×1024）を描く。 */
export function drawObiSpine<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.obiSpine;
  ctx.fillStyle = "#f6f3ec";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#171a22";
  ctx.fillRect(0, 0, width, 92);
  ctx.fillRect(0, height - 18, width, 18);

  ctx.save();
  ctx.translate(width / 2, height / 2 + 24);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#14161b";
  ctx.font = '600 40px "Hiragino Mincho ProN", Inter, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${props.title || ""}   /   ${props.artist || ""}`, 0, 0);
  ctx.restore();
}

/** Recoda 細帯の背面（256×1024）：ミニ JAN バーコードを描く。 */
export function drawObiBack<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.obiBack;
  ctx.fillStyle = "#f6f3ec";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#171a22";
  ctx.fillRect(0, 0, width, 92);
  ctx.fillRect(0, height - 18, width, 18);

  ctx.fillStyle = "#181a20";
  let bx = 38;
  const widths = [3, 2, 5, 2, 3, 4, 2, 2, 5, 3, 2, 4, 3, 2, 5, 2, 3, 4, 2, 3, 5, 2, 2, 4, 3];
  for (const [i, w] of widths.entries()) {
    if (i % 2 === 0) {
      ctx.fillRect(bx, 760, w * 2.2, 110);
    }
    bx += w * 2.5;
  }
  const digits = props.barcodeDigits || "4988001041826";
  const formattedDigits =
    digits.length >= 13
      ? `${digits.slice(0, 1)} ${digits.slice(1, 7)} ${digits.slice(7, 13)}`
      : digits;
  ctx.font = "500 16px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(formattedDigits, width / 2, 896);
  ctx.fillStyle = "rgba(20, 22, 28, 0.55)";
  ctx.fillText("MADE IN JAPAN", width / 2, 945);
}

/** ジャケット画像のみをアートワーク非干渉で全面描画する（1024×1024）。 */
export function drawJacketCover<TImage>(
  ctx: BlindCdCanvas2D<TImage>,
  props: BlindCDProps<TImage>,
): void {
  const { width, height } = BLIND_CD_TEXTURE_SIZES.jacketCover;
  if (props.jacketImg) {
    ctx.drawImage(props.jacketImg, 0, 0, width, height);
  } else {
    ctx.fillStyle = "#141820";
    ctx.fillRect(0, 0, width, height);
  }
}
