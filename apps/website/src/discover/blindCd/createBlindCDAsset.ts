import * as THREE from 'three';
import type { BlindCDPartMode, BlindCDProps, BlindCDStage } from './types';

/** Three.js r152+ (SRGBColorSpace) と r128〜r151 (sRGBEncoding) の両対応ヘルパー */
function applySRGB(tex: THREE.Texture): THREE.Texture {
  const t = tex as unknown as Record<string, unknown>;
  const T = THREE as unknown as Record<string, unknown>;
  if ('SRGBColorSpace' in T && 'colorSpace' in t) {
    t.colorSpace = T.SRGBColorSpace;
  } else if ('sRGBEncoding' in T) {
    t.encoding = T.sRGBEncoding;
  }
  tex.anisotropy = 8;
  return tex;
}

function generateRandomBarcodeDigits(): string {
  let out = '4988';
  for (let i = 0; i < 9; i++) out += Math.floor(Math.random() * 10);
  return out;
}

function generateRandomCatalogNo(): string {
  const n = Math.floor(10 + Math.random() * 1980);
  return 'No. ' + String(n).padStart(4, '0');
}

function generateRandomDuration(): string {
  const m = 2 + Math.floor(Math.random() * 4);
  const sec = Math.floor(Math.random() * 60);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

function drawBarcode(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  digits: string,
  darkColor = '#1c1817'
): void {
  ctx.fillStyle = darkColor;
  let seed = 0;
  for (let i = 0; i < digits.length; i++) {
    seed = (seed * 31 + digits.charCodeAt(i)) >>> 0;
  }
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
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

  ctx.font = '500 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(digits, x + width / 2, y + height + 16);
  ctx.textAlign = 'left';
}

function wrapJapaneseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = String(text || '').split(/\r?\n/);
  paragraphs.forEach((para) => {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line += ch;
      }
    }
    if (line.length > 0) lines.push(line);
  });
  return lines;
}

export function makeEnvelopeFrontTexture(
  baseImg: HTMLImageElement | null,
  props: BlindCDProps
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1060;
  const ctx = c.getContext('2d')!;

  if (baseImg) {
    ctx.drawImage(baseImg, 0, 0, c.width, c.height);
  } else {
    ctx.fillStyle = '#5c3638';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#f4f3eb';
    ctx.fillRect(216, 208, 622, 686);
  }

  // 一回り大きい白地シールをクラフト紙の上に重ね、上下余白を詰めて文字を統一サイズで大きく見せる
  const sx = 128, sy = 148, sw = 768, sh = 784;
  ctx.save();
  ctx.shadowColor = 'rgba(20, 8, 8, 0.32)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#f5f4ee';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();

  ctx.fillStyle = '#090707';
  ctx.font = '700 44px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(props.catalogNo || 'No. 0001', sx + 34, sy + 24);

  // 全カード共通の統一フォントサイズ（40px / 行送り 56px）：最大 140 文字が 9〜10 行で綺麗に収まる
  const maxTextW = sw - 68;
  const bodyTop = sy + 86;
  const bodyAreaH = sh - 172;
  const fontSize = 40;
  const lineH = 56;

  ctx.fillStyle = '#070505';
  ctx.font = `600 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", serif`;
  const maxVisibleLines = Math.max(1, Math.floor(bodyAreaH / lineH));
  const reviewLines = wrapJapaneseText(ctx, props.review, maxTextW).slice(0, maxVisibleLines);
  const blockH = reviewLines.length * lineH;
  const startY = bodyTop + Math.max(0, (bodyAreaH - blockH) * 0.35);
  reviewLines.forEach((line, idx) => {
    ctx.fillText(line, sx + 34, startY + idx * lineH);
  });

  drawBarcode(ctx, sx + 34, sy + sh - 76, 212, 38, props.barcodeDigits || '4988001024809', '#090707');

  const badgeW = 240, badgeH = 46;
  const bx = sx + sw - badgeW - 34;
  const by = sy + sh - 74;
  ctx.fillStyle = '#110e0e';
  ctx.fillRect(bx, by, badgeW, badgeH);
  ctx.fillStyle = '#f6f2ea';
  ctx.font = '600 23px "Inter", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((props.duration || '04:00') + ' (TRACK)', bx + badgeW / 2, by + badgeH / 2 + 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeEnvelopeBackTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#5c3638';
  ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const a = Math.random() * 0.065;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,240,225,${a})` : `rgba(18,7,7,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(22, 9, 9, 0.14)';
  ctx.fillRect(0, 0, 1024, 155);
  ctx.strokeStyle = 'rgba(20, 8, 8, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 155);
  ctx.lineTo(1024, 155);
  ctx.stroke();

  ctx.fillStyle = 'rgba(18, 7, 7, 0.08)';
  ctx.fillRect(496, 155, 32, 869);
  ctx.strokeStyle = 'rgba(20, 8, 8, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(512, 155);
  ctx.lineTo(512, 1024);
  ctx.stroke();

  ctx.fillStyle = 'rgba(225, 206, 178, 0.28)';
  ctx.font = '500 16px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('— FOLDED PAPER SLEEVE —', 512, 120);

  ctx.fillStyle = 'rgba(225, 206, 178, 0.65)';
  ctx.font = '500 22px serif';
  ctx.fillText('BLIND TRACK ARCHIVE  —  ' + (props.catalogNo || 'No. 0248'), 512, 875);
  ctx.font = '400 15px sans-serif';
  ctx.fillStyle = 'rgba(225, 206, 178, 0.45)';
  ctx.fillText('OPEN FROM TOP EDGE TO REVEAL TRACK & ARTWORK', 512, 916);

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

export function makeSealStickerTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f2eadb';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 4000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 95, 72, 0.06)' : 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = '#6b4240';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 10, 232, 492);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(20, 18, 216, 476);

  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = 'rgba(107, 66, 64, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 256);
  ctx.lineTo(240, 256);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#4a2829';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px serif';
  ctx.fillText('SEALED', 128, 355);
  ctx.font = '600 17px sans-serif';
  ctx.fillStyle = '#7b504e';
  ctx.fillText('▲ PEEL TO OPEN', 128, 408);

  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(Math.PI);
  ctx.fillStyle = '#4a2829';
  ctx.font = '600 28px serif';
  ctx.fillText(props.catalogNo || 'No. 0248', 0, -22);
  ctx.font = '500 16px sans-serif';
  ctx.fillStyle = '#7b504e';
  ctx.fillText('BLIND TRACK', 0, 22);
  ctx.restore();

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeBackInlayTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 900;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 900);
  grad.addColorStop(0, '#141923');
  grad.addColorStop(1, '#0b0d13');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 900);

  ctx.strokeStyle = 'rgba(235, 224, 205, 0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 48, 920, 804);

  ctx.fillStyle = '#e7c98f';
  ctx.font = '500 24px sans-serif';
  ctx.fillText((props.artistEn || props.artist || 'ARTIST').toUpperCase(), 96, 130);

  ctx.fillStyle = '#f5f0e6';
  ctx.font = '600 44px serif';
  ctx.fillText(props.title || 'Untitled Track', 96, 194);

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(96, 232, 832, 2);

  const tracks =
    props.tracks && props.tracks.length > 0
      ? props.tracks
      : [{ no: '01', title: props.title || 'Untitled', duration: props.duration || '04:00' }];

  ctx.font = '400 28px serif';
  tracks.slice(0, 5).forEach((t, i) => {
    const y = 315 + i * 68;
    ctx.fillStyle = 'rgba(231, 201, 143, 0.85)';
    ctx.fillText(t.no || String(i + 1).padStart(2, '0'), 96, y);
    ctx.fillStyle = '#efeae0';
    ctx.fillText(i === 0 ? props.title || t.title : t.title, 166, y);
    ctx.fillStyle = 'rgba(239, 234, 224, 0.55)';
    ctx.textAlign = 'right';
    ctx.fillText(i === 0 ? props.duration || t.duration : t.duration, 922, y);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = 'rgba(239, 234, 224, 0.44)';
  ctx.font = '400 18px sans-serif';
  ctx.fillText('℗ & © 2026 BLIND TRACK ARCHIVE / ' + (props.catalogNo || 'No. 0248'), 96, 755);
  ctx.fillText('STEREO / COMPACT DISC DIGITAL AUDIO', 96, 788);

  ctx.fillStyle = '#f3eee4';
  ctx.fillRect(718, 708, 208, 100);
  drawBarcode(ctx, 730, 722, 184, 54, props.barcodeDigits || '4988001024809', '#181616');

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeSpineTextTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#12161f';
  ctx.fillRect(0, 0, 128, 1024);

  ctx.save();
  ctx.translate(64, 512);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e7c98f';
  ctx.font = '600 26px sans-serif';
  ctx.fillText(props.catalogNo || 'No. 0248', -370, 0);
  ctx.fillStyle = '#f5f0e6';
  ctx.font = '600 32px serif';
  ctx.fillText((props.title || '') + '  /  ' + (props.artist || ''), 40, 0);
  ctx.restore();

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeLinerNotesTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f3ede1';
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.strokeStyle = 'rgba(60, 48, 44, 0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(52, 52, 920, 920);

  ctx.fillStyle = '#6c5d56';
  ctx.font = '500 24px serif';
  ctx.fillText((props.catalogNo || 'No. 0248') + '  —  LINER NOTE', 96, 130);

  ctx.fillStyle = '#241c1a';
  ctx.font = '600 42px serif';
  ctx.fillText(props.title || 'Untitled', 96, 220);

  ctx.fillStyle = '#5c4d47';
  ctx.font = '400 26px sans-serif';
  ctx.fillText((props.artist || '') + '  /  ' + (props.duration || '04:00'), 96, 272);

  ctx.fillStyle = 'rgba(36, 28, 26, 0.16)';
  ctx.fillRect(96, 315, 832, 2);

  ctx.fillStyle = '#2e2421';
  ctx.font = '400 32px serif';
  const lines = wrapJapaneseText(ctx, props.review, 820).slice(0, 7);
  lines.forEach((line, i) => {
    ctx.fillText(line, 96, 405 + i * 60);
  });

  ctx.fillStyle = '#7c6c64';
  ctx.font = '400 22px sans-serif';
  ctx.fillText('Review by ' + (props.reviewer || '@anonymous'), 96, 890);

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeCDLabelTexture(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  const cx = 512, cy = 512;

  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(0, 0, 1024, 1024);

  if (props.jacketImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 495, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(props.jacketImg, 0, 0, 1024, 1024);
    const vig = ctx.createRadialGradient(cx, cy, 150, cx, cy, 500);
    vig.addColorStop(0, 'rgba(12,14,18,0.26)');
    vig.addColorStop(1, 'rgba(12,14,18,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(248, 244, 236, 0.94)';
  ctx.textAlign = 'center';
  ctx.font = '500 24px sans-serif';
  ctx.fillText(
    (props.catalogNo || 'No. 0248').toUpperCase() +
      '  •  ' +
      (props.artistEn || props.artist || '').toUpperCase(),
    cx,
    215
  );
  ctx.font = '600 34px serif';
  ctx.fillText(props.title || '', cx, 835);

  ctx.beginPath();
  ctx.arc(cx, cy, 178, 0, Math.PI * 2);
  ctx.fillStyle = '#d3dbe4';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makeFrontCoverWithTitle(props: BlindCDProps): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;
  if (props.jacketImg) {
    ctx.drawImage(props.jacketImg, 0, 0, 1024, 1024);
  } else {
    ctx.fillStyle = '#18202c';
    ctx.fillRect(0, 0, 1024, 1024);
  }
  const grad = ctx.createLinearGradient(0, 740, 0, 1024);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 740, 1024, 284);

  ctx.fillStyle = 'rgba(255, 248, 238, 0.86)';
  ctx.font = '500 26px sans-serif';
  ctx.fillText((props.artistEn || props.artist || '').toUpperCase(), 58, 905);
  ctx.fillStyle = 'rgba(255, 252, 246, 0.96)';
  ctx.font = '600 48px serif';
  ctx.fillText(props.title || '', 58, 965);

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function makePlayerBackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
  grad.addColorStop(0, '#dcd7ce');
  grad.addColorStop(1, '#c8c1b6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  for (let y = 0; y < 1024; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(60,55,48,0.04)';
    ctx.fillRect(0, y, 1024, 1);
  }

  ctx.strokeStyle = 'rgba(70, 64, 58, 0.25)';
  ctx.lineWidth = 3;
  ctx.strokeRect(110, 120, 804, 784);

  [
    [145, 155],
    [879, 155],
    [145, 869],
    [879, 869],
  ].forEach(([fx, fy]) => {
    ctx.beginPath();
    ctx.arc(fx, fy, 36, 0, Math.PI * 2);
    ctx.fillStyle = '#2a2827';
    ctx.fill();
  });

  ctx.fillStyle = '#47423c';
  ctx.textAlign = 'center';
  ctx.font = '600 32px sans-serif';
  ctx.fillText('CP-01  COMPACT DISC PLAYER', 512, 340);
  ctx.font = '400 20px monospace';
  ctx.fillStyle = '#635c54';
  ctx.fillText('BLIND TRACK AUDIO  •  DESIGNED IN TOKYO', 512, 390);
  ctx.fillText('INPUT: USB-C DC 5V / 1.0A   •   BLUETOOTH 5.3', 512, 435);

  ctx.fillStyle = '#2c2927';
  ctx.beginPath();
  ctx.arc(340, 745, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(468, 732, 88, 26);
  ctx.fillRect(650, 734, 62, 22);
  ctx.fillStyle = '#575049';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('PHONES', 340, 800);
  ctx.fillText('USB-C 5V', 512, 800);
  ctx.fillText('HOLD', 681, 800);

  return applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;
}

function createPlayerOledUpdater() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const tex = applySRGB(new THREE.CanvasTexture(c)) as THREE.CanvasTexture;

  function draw(isPlaying: boolean, elapsedSec: number, props: BlindCDProps) {
    ctx.fillStyle = '#111214';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = 'rgba(255, 198, 120, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, 504, 120);

    const mm = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const ss = String(Math.floor(elapsedSec % 60)).padStart(2, '0');

    ctx.fillStyle = isPlaying ? '#fbbf24' : '#78716c';
    ctx.font = '600 32px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(isPlaying ? '▶ 01' : '❚❚ --', 24, 52);

    ctx.fillStyle = '#fde68a';
    ctx.font = '600 34px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      isPlaying ? `${mm}:${ss} / ${props.duration || '04:18'}` : 'INSERT DISC',
      486,
      52
    );

    ctx.fillStyle = 'rgba(253, 230, 138, 0.78)';
    ctx.font = '500 22px serif';
    ctx.textAlign = 'left';
    const label = isPlaying
      ? `${props.title || ''} — ${props.artist || ''}`
      : 'BLIND TRACK COMPACT PLAYER CP-01';
    ctx.fillText(label.slice(0, 26), 24, 102);

    tex.needsUpdate = true;
  }

  return { tex, draw };
}

function createCDDataShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir1: { value: new THREE.Vector3(0.55, 0.65, 0.72).normalize() },
      uLightDir2: { value: new THREE.Vector3(-0.62, -0.35, 0.68).normalize() },
      uLightDir3: { value: new THREE.Vector3(0.2, -0.5, -0.82).normalize() },
    },
    vertexShader: `
      varying vec2 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldRight;
      varying vec3 vWorldUp;
      void main() {
        vLocalPos = position.xy;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vWorldRight  = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vWorldUp     = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uLightDir1;
      uniform vec3 uLightDir2;
      uniform vec3 uLightDir3;
      varying vec2 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldRight;
      varying vec3 vWorldUp;

      vec3 spectralColor(float t) {
        vec3 a = vec3(0.54, 0.54, 0.56);
        vec3 b = vec3(0.46, 0.45, 0.44);
        vec3 c = vec3(1.0, 1.0, 1.0);
        vec3 d = vec3(0.00, 0.33, 0.67);
        return a + b * cos(6.28318 * (c * t + d));
      }

      vec3 evalDiffraction(vec3 L, vec3 V, vec3 N, vec3 T, float r, float dataMask) {
        vec3 H = normalize(L + V);
        float NdotL = max(dot(N, L), 0.0);
        float NdotH = max(dot(N, H), 0.0);
        float TdotH = dot(T, H);
        float radialDot = dot(normalize(cross(N, T)), H);
        float anisoSpec = pow(max(1.0 - abs(TdotH), 0.0), 16.0) * pow(NdotH, 3.0);
        float sharpGlint = pow(NdotH, 48.0) * 0.55;
        float phase = abs(radialDot) * 2.6 + abs(TdotH) * 0.45 + r * 0.22;
        vec3 rainbow = spectralColor(phase);
        float fan = pow(max(1.0 - abs(TdotH), 0.0), 5.0) * smoothstep(0.02, 0.35, NdotL + 0.15);
        vec3 specBase = vec3(0.92, 0.95, 1.0) * (anisoSpec * 0.65 + sharpGlint);
        vec3 irid = rainbow * fan * 0.92 * dataMask;
        return (specBase + irid) * (0.35 + 0.65 * NdotL);
      }

      void main() {
        float r = length(vLocalPos) / 1.21;
        float angle = atan(vLocalPos.y, vLocalPos.x);
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec2 localTangent = normalize(vec2(-vLocalPos.y, vLocalPos.x));
        vec3 T = normalize(localTangent.x * vWorldRight + localTangent.y * vWorldUp);

        float dataMask = smoothstep(0.35, 0.39, r) * (1.0 - smoothstep(0.945, 0.97, r));
        float clampMask = 1.0 - smoothstep(0.29, 0.32, r);
        float stackingRing = smoothstep(0.012, 0.0, abs(r - 0.285));
        float matrixRing = smoothstep(0.025, 0.0, abs(r - 0.345)) * (0.5 + 0.5 * sin(angle * 42.0));

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 mirrorBase = mix(vec3(0.68, 0.72, 0.77), vec3(0.92, 0.95, 0.99), fresnel);
        vec3 col = mirrorBase * (0.97 + 0.03 * sin(r * 420.0));

        col += evalDiffraction(uLightDir1, V, N, T, r, dataMask) * 0.95;
        col += evalDiffraction(uLightDir2, V, N, T, r, dataMask) * 0.72;
        col += evalDiffraction(uLightDir3, V, N, T, r, dataMask) * 0.48;

        col *= (1.0 - smoothstep(0.008, 0.0, abs(r - 0.78)) * 0.09);
        vec3 clampCol = mix(vec3(0.55, 0.58, 0.62), vec3(0.84, 0.87, 0.92), fresnel);
        col = mix(col, clampCol, clampMask * 0.72);
        col += vec3(0.28) * stackingRing;
        col -= vec3(0.14) * matrixRing;
        col = mix(col, vec3(0.86, 0.90, 0.95), smoothstep(0.955, 0.995, r) * 0.5);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createPillowyEnvelopeGeometry(
  w: number,
  h: number,
  sideSign: 1 | -1
): THREE.PlaneGeometry {
  const geom = new THREE.PlaneGeometry(w, h, 48, 44);
  const pos = geom.attributes.position;
  const smoothstep = (e0: number, e1: number, val: number) => {
    const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = Math.max(0, Math.min(1, (x + w / 2) / w));
    const v = Math.max(0, Math.min(1, (y + h / 2) / h));

    const leftEase = smoothstep(0.0, 0.035, u);
    const rightEase = smoothstep(0.0, 0.035, 1.0 - u);
    const botEase = smoothstep(0.0, 0.045, v);
    const topMouth = 0.96 + 0.04 * Math.cos(Math.max(0, (v - 0.85) / 0.15) * Math.PI * 0.5);
    const crown = 0.024 * Math.max(0, Math.sin(u * Math.PI)) * Math.max(0, Math.sin(v * Math.PI));

    const envelopeDepth =
      0.215 * leftEase * rightEase * botEase * topMouth + crown * leftEase * rightEase * botEase;
    const z = sideSign * (0.008 + envelopeDepth);

    let ny = y;
    if (sideSign > 0 && v > 0.88) {
      const distFromMidX = Math.abs(u - 0.5);
      if (distFromMidX < 0.22) {
        const notch = Math.cos((distFromMidX / 0.22) * Math.PI * 0.5);
        const topWeight = (v - 0.88) / 0.12;
        ny -= notch * topWeight * 0.1;
      }
    }
    pos.setXYZ(i, x, ny, z);
  }

  if (sideSign < 0) {
    const idx = geom.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    const uv = geom.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, 1.0 - uv.getX(i));
    }
  }

  geom.computeVertexNormals();
  return geom;
}

export function updateSealGeometry(
  geom: THREE.PlaneGeometry,
  peelProgress: number,
  envH: number,
  peelBias = 0
): void {
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const topEdgeY = envH / 2 + 0.018;
  const frontZ = 0.258;
  const backZ = -0.258;
  const frontLen = 0.52;
  const backLen = 0.48;
  const halfW = 0.24;
  const p = Math.max(0, Math.min(1, peelProgress));
  const bias = Math.max(-1, Math.min(1, peelBias));

  // 斜め引っ張り角度（最大 ±32°）。等長変換（弧長保存）のまま斜めの折り目でめくる
  const alpha = bias * 0.56;
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const minProj = -halfW * Math.abs(sinA);
  const maxProj = frontLen * cosA + halfW * Math.abs(sinA);

  const curlR = 0.068;
  const peelSpan = maxProj - minProj;
  const peelFront = minProj + p * (peelSpan + 0.36);
  const creaseProj = Math.min(maxProj, peelFront);
  const detachLift = Math.max(0, peelFront - maxProj);
  const detachShiftX = detachLift * sinA * 0.85;
  const detachShiftY = detachLift * cosA;

  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const x0 = (u - 0.5) * (halfW * 2);

    let x = x0;
    let y: number;
    let z: number;

    if (v <= 0.5) {
      // 前面シール: s = 0 が下端 (▲ PEEL TO OPEN)、s = frontLen が上端の折り目
      const s = (v / 0.5) * frontLen;
      const proj = s * cosA + x0 * sinA;
      if (proj >= creaseProj) {
        // まだ貼られている部分：封筒前面にぴったり留まる（伸びない）
        x = x0 + detachShiftX;
        y = topEdgeY - frontLen + s + detachShiftY;
        z = frontZ + detachLift * 0.16;
      } else {
        // 斜めの折り目 (proj = creaseProj) を軸に半径 curlR の円弧で 180° 折り返して斜め方向へめくれる
        const d = creaseProj - proj;
        const xCrease = x0 + d * sinA;
        const sCrease = s + d * cosA;
        const arcLen = Math.PI * curlR;
        if (d <= arcLen) {
          const theta = d / curlR;
          const backStep = curlR * Math.sin(theta);
          x = xCrease - backStep * sinA + detachShiftX;
          y = topEdgeY - frontLen + (sCrease - backStep * cosA) + detachShiftY;
          z = frontZ + curlR * (1 - Math.cos(theta)) + detachLift * 0.16;
        } else {
          const tail = d - arcLen;
          x = xCrease + tail * sinA + detachShiftX;
          y = topEdgeY - frontLen + (sCrease + tail * cosA) + detachShiftY;
          z = frontZ + 2 * curlR + tail * 0.16 + detachLift * 0.16;
        }
      }
    } else {
      // 上端アーチ〜背面フラップ：前面が剥がれ切った後（detachLift > 0）に引っ張り方向へ抜ける
      const t = (v - 0.5) / 0.5;
      const wrapT = Math.min(1, t / 0.22);
      const angle = wrapT * Math.PI;
      const archR = (frontZ - backZ) * 0.5;
      x = x0 + detachShiftX;
      if (t <= 0.22) {
        y = topEdgeY + Math.sin(angle) * 0.055 + detachShiftY;
        z = Math.cos(angle) * archR + detachLift * 0.12;
      } else {
        const backT = (t - 0.22) / 0.78;
        y = topEdgeY - backLen * backT + detachShiftY;
        z = backZ - detachLift * 0.08;
      }
    }
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
}

export interface BlindCDAssetInstance {
  root: THREE.Group;
  envelopeGroup: THREE.Group;
  sealGroup: THREE.Group;
  jewelCaseGroup: THREE.Group;
  lidPivot: THREE.Group;
  cdGroup: THREE.Group;
  playerGroup: THREE.Group;
  playerDoorPivot: THREE.Group;
  setStage: (stage: BlindCDStage) => void;
  setPart: (part: BlindCDPartMode) => void;
  setPlaying: (playing: boolean) => void;
  setManualSealPeel: (progress: number | null, bias?: number) => void;
  updateProps: (nextProps: Partial<BlindCDProps>) => void;
  update: (deltaSeconds: number) => void;
  getStage: () => BlindCDStage;
  getPart: () => BlindCDPartMode;
  isPlaying: () => boolean;
  dispose: () => void;
}

type PaperGrainTextures = {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
};

let cachedPaperGrain: PaperGrainTextures | null = null;

/**
 * 紙の微細なパルプ繊維とザラつきを物理再現するタイリング用 normalMap / roughnessMap を生成（1 回だけキャッシュ）。
 * チルト時に斜め光が紙表面のマイクロ凹凸を拾い、視覚的にも触覚感が伝わる。
 */
function getPaperGrainTextures(): PaperGrainTextures {
  if (cachedPaperGrain) {
    return cachedPaperGrain;
  }
  const size = 256;
  const height = new Float32Array(size * size);

  let seed = 0x51a7_39f1;
  const rand = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 0xffff_ffff;
  };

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
      height[iy * size + ix] = Math.max(-1, Math.min(1, height[iy * size + ix] + amp));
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
        height[y * size + x] * 0.44 +
        (height[y * size + xm] +
          height[y * size + xp] +
          height[ym * size + x] +
          height[yp * size + x]) *
          0.11 +
        (height[ym * size + xm] +
          height[ym * size + xp] +
          height[yp * size + xm] +
          height[yp * size + xp]) *
          0.03;
    }
  }

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalCtx = normalCanvas.getContext('2d')!;
  const normalImg = normalCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);

  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (smooth[y * size + xp] - smooth[y * size + xm]) * strength;
      const dy = (smooth[yp * size + x] - smooth[ym * size + x]) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;

      normalImg.data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalImg.data[idx + 3] = 255;

      const rVal = Math.round(Math.max(214, Math.min(255, 236 - smooth[y * size + x] * 26)));
      roughImg.data[idx] = rVal;
      roughImg.data[idx + 1] = rVal;
      roughImg.data[idx + 2] = rVal;
      roughImg.data[idx + 3] = 255;
    }
  }

  normalCtx.putImageData(normalImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(6, 6);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.needsUpdate = true;

  cachedPaperGrain = { normalMap, roughnessMap };
  return cachedPaperGrain;
}

export function createBlindCDAsset(
  envBaseImg: HTMLImageElement | null,
  initialProps: BlindCDProps
): BlindCDAssetInstance {
  let props: BlindCDProps = { ...initialProps };
  const root = new THREE.Group();
  root.name = 'BlindCDAssetRoot';

  const envW = 3.6;
  const envH = 3.48;

  // 1. Pillowy Top-Opening Envelope
  const envelopeGroup = new THREE.Group();
  envelopeGroup.name = 'Envelope';

  const paperGrain = getPaperGrainTextures();

  const envFrontMat = new THREE.MeshStandardMaterial({
    map: makeEnvelopeFrontTexture(envBaseImg, props),
    normalMap: paperGrain.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  const envBackMat = new THREE.MeshStandardMaterial({
    map: makeEnvelopeBackTexture(props),
    normalMap: paperGrain.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
    side: THREE.FrontSide,
  });
  const envInnerMat = new THREE.MeshStandardMaterial({
    color: 0x3f2425,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.BackSide,
  });

  const frontSheetGeom = createPillowyEnvelopeGeometry(envW, envH, 1);
  const backSheetGeom = createPillowyEnvelopeGeometry(envW, envH, -1);

  const envFrontMesh = new THREE.Mesh(frontSheetGeom, envFrontMat);
  envFrontMesh.name = 'EnvelopeFront';
  envelopeGroup.add(envFrontMesh, new THREE.Mesh(frontSheetGeom, envInnerMat));

  const envBackMesh = new THREE.Mesh(backSheetGeom, envBackMat);
  envBackMesh.name = 'EnvelopeBack';
  envelopeGroup.add(envBackMesh, new THREE.Mesh(backSheetGeom, envInnerMat));

  // Top Peelable Sealing Tape（斜めめくりが滑らかになるよう横方向の分割数を増やす）
  const sealGeom = new THREE.PlaneGeometry(0.48, 1.0, 12, 36);
  updateSealGeometry(sealGeom, 0, envH);
  const sealFrontMat = new THREE.MeshStandardMaterial({
    map: makeSealStickerTexture(props),
    normalMap: paperGrain.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.8,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
    side: THREE.FrontSide,
  });
  const sealGlueMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc8,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 1,
    side: THREE.BackSide,
  });
  const sealGroup = new THREE.Group();
  sealGroup.name = 'SealSticker';
  const sealFrontMesh = new THREE.Mesh(sealGeom, sealFrontMat);
  sealFrontMesh.name = 'SealStickerFront';
  const sealBackMesh = new THREE.Mesh(sealGeom, sealGlueMat);
  sealBackMesh.name = 'SealStickerGlue';
  sealGroup.add(sealFrontMesh, sealBackMesh);
  envelopeGroup.add(sealGroup);
  root.add(envelopeGroup);

  // 2. High-Realism 10.4mm CD Jewel Case
  const jewelCaseGroup = new THREE.Group();
  jewelCaseGroup.name = 'JewelCase';

  const caseW = 3.24;
  const caseH = 2.85;
  const caseD = 0.24;
  const spineW = 0.3;
  const railT = 0.042;
  const gap = 0.004;

  const acrylicFrameMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef4fa,
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.12,
    reflectivity: 0.95,
    depthWrite: false,
  });
  const acrylicEdgeLineMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.22,
  });

  function addAcrylicBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    name?: string,
    order = 10
  ) {
    const geom = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geom, acrylicFrameMat);
    mesh.position.set(x, y, z);
    if (name) mesh.name = name;
    mesh.renderOrder = order;
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geom), acrylicEdgeLineMat));
    parent.add(mesh);
    return mesh;
  }

  const darkTrayMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.42,
    metalness: 0.18,
  });
  const trayHighlightMat = new THREE.MeshStandardMaterial({
    color: 0x252830,
    roughness: 0.34,
    metalness: 0.24,
  });

  const backInlayMat = new THREE.MeshStandardMaterial({
    map: makeBackInlayTexture(props),
    roughness: 0.52,
    metalness: 0.04,
  });
  const backInlayMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(caseW - spineW - 0.08, caseH - 0.1),
    backInlayMat
  );
  backInlayMesh.rotation.y = Math.PI;
  backInlayMesh.position.set(spineW / 2 - 0.02, 0, -caseD / 2 + 0.016);
  backInlayMesh.name = 'JewelCaseBackInlay';
  jewelCaseGroup.add(backInlayMesh);

  const trayFloor = new THREE.Mesh(
    new THREE.BoxGeometry(caseW - railT * 2 - gap, caseH - railT * 2 - gap, 0.036),
    darkTrayMat
  );
  trayFloor.position.set(0, 0, -0.068);
  trayFloor.name = 'JewelCaseTray';
  jewelCaseGroup.add(trayFloor);

  const spineInlayMat = new THREE.MeshStandardMaterial({
    map: makeSpineTextTexture(props),
    roughness: 0.55,
    metalness: 0.04,
  });
  const spineInlay = new THREE.Mesh(
    new THREE.PlaneGeometry(caseD - 0.05, caseH - 0.1),
    spineInlayMat
  );
  spineInlay.rotation.y = -Math.PI / 2;
  spineInlay.position.set(-caseW / 2 + 0.026, 0, 0);
  jewelCaseGroup.add(spineInlay);

  addAcrylicBox(
    jewelCaseGroup,
    spineW,
    caseH - railT * 2 - gap,
    caseD - 0.02,
    -caseW / 2 + spineW / 2,
    0,
    0,
    'JewelCaseSpine',
    11
  );
  for (let i = 0; i < 7; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.014, caseH - 0.18, 0.045), trayHighlightMat);
    rib.position.set(-caseW / 2 + 0.055 + i * 0.033, 0, -0.022);
    jewelCaseGroup.add(rib);
  }

  addAcrylicBox(jewelCaseGroup, caseW, railT, caseD, 0, caseH / 2 - railT / 2, 0, undefined, 12);
  addAcrylicBox(jewelCaseGroup, caseW, railT, caseD, 0, -caseH / 2 + railT / 2, 0, undefined, 12);
  addAcrylicBox(
    jewelCaseGroup,
    railT,
    caseH - railT * 2 - gap,
    caseD,
    caseW / 2 - railT / 2,
    0,
    0,
    undefined,
    12
  );
  addAcrylicBox(
    jewelCaseGroup,
    caseW - gap,
    caseH - gap,
    0.016,
    0,
    0,
    -caseD / 2 + 0.004,
    undefined,
    13
  );

  const wellCenterX = 0.16;
  const wellWall = new THREE.Mesh(new THREE.RingGeometry(1.245, 1.33, 72), trayHighlightMat);
  wellWall.position.set(wellCenterX, 0, -0.044);
  jewelCaseGroup.add(wellWall);

  const wellCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(1.255, 1.255, 0.048, 72, 1, true),
    trayHighlightMat
  );
  wellCylinder.rotation.x = Math.PI / 2;
  wellCylinder.position.set(wellCenterX, 0, -0.024);
  jewelCaseGroup.add(wellCylinder);

  const hubGroup = new THREE.Group();
  hubGroup.position.set(wellCenterX, 0, -0.044);
  const hubBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.042, 24), darkTrayMat);
  hubBase.rotation.x = Math.PI / 2;
  hubBase.position.z = 0.022;
  hubGroup.add(hubBase);

  const hubRing = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 10, 24), trayHighlightMat);
  hubRing.position.z = 0.056;
  hubGroup.add(hubRing);

  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.13, 0.052), trayHighlightMat);
    tooth.position.set(Math.cos(ang) * 0.125, Math.sin(ang) * 0.125, 0.044);
    tooth.rotation.z = ang + Math.PI / 2;
    hubGroup.add(tooth);
  }
  jewelCaseGroup.add(hubGroup);

  const pinMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.35 });
  const pinTop = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 16), pinMat);
  pinTop.position.set(-caseW / 2 + 0.14, caseH / 2 - 0.02, caseD / 2 - 0.04);
  const pinBot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.06, 16), pinMat);
  pinBot.position.set(-caseW / 2 + 0.14, -caseH / 2 + 0.02, caseD / 2 - 0.04);
  jewelCaseGroup.add(pinTop, pinBot);

  // 3. Hinged Front Plastic Lid
  const lidPivot = new THREE.Group();
  lidPivot.name = 'CaseLidPivot';
  lidPivot.position.set(-caseW / 2 + 0.14, 0, caseD / 2 - 0.012);

  const lidW = caseW - 0.14;
  const bookletW = lidW - 0.24;
  const bookletH = caseH - 0.12;

  const frontCoverMat = new THREE.MeshStandardMaterial({
    map: makeFrontCoverWithTitle(props),
    roughness: 0.36,
    metalness: 0.04,
  });
  const frontCoverPlane = new THREE.Mesh(new THREE.PlaneGeometry(bookletW, bookletH), frontCoverMat);
  frontCoverPlane.position.set(lidW / 2 + 0.07, 0, 0.01);
  frontCoverPlane.name = 'CaseLidFront';
  lidPivot.add(frontCoverPlane);

  const innerLinerMat = new THREE.MeshStandardMaterial({
    map: makeLinerNotesTexture(props),
    roughness: 0.72,
    metalness: 0.02,
  });
  const innerLinerPlane = new THREE.Mesh(new THREE.PlaneGeometry(bookletW, bookletH), innerLinerMat);
  innerLinerPlane.rotation.y = Math.PI;
  innerLinerPlane.position.set(lidW / 2 + 0.07, 0, -0.01);
  innerLinerPlane.name = 'CaseLidInner';
  lidPivot.add(innerLinerPlane);

  addAcrylicBox(lidPivot, lidW, caseH - 0.01, 0.024, lidW / 2, 0, 0.03, 'CaseLidGlass', 16);

  const tabMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    transparent: true,
    opacity: 0.55,
    roughness: 0.15,
    depthWrite: false,
  });
  [
    [lidW * 0.32, caseH / 2 - 0.075],
    [lidW * 0.78, caseH / 2 - 0.075],
    [lidW * 0.32, -caseH / 2 + 0.075],
    [lidW * 0.78, -caseH / 2 + 0.075],
  ].forEach(([tx, ty]) => {
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.022), tabMat);
    tab.position.set(tx, ty, 0.026);
    tab.renderOrder = 17;
    lidPivot.add(tab);
  });

  jewelCaseGroup.add(lidPivot);

  // 4. 3D CD Disc (Top label + Bottom GLSL anisotropic diffraction shader)
  const cdGroup = new THREE.Group();
  cdGroup.name = 'CDDisc';
  cdGroup.position.set(wellCenterX, 0, 0.008);

  const outerR = 1.21;
  const innerR = 0.21;
  const discThickness = 0.026;

  const cdTopMat = new THREE.MeshStandardMaterial({
    map: makeCDLabelTexture(props),
    roughness: 0.3,
    metalness: 0.26,
  });
  const cdBottomMat = createCDDataShaderMaterial();
  const cdEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xdce6f2,
    roughness: 0.16,
    metalness: 0.72,
  });

  const cdTop = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 80), cdTopMat);
  cdTop.position.z = discThickness / 2;
  cdTop.name = 'CDDiscTop';
  const cdBottom = new THREE.Mesh(new THREE.RingGeometry(innerR, outerR, 80), cdBottomMat);
  cdBottom.rotation.y = Math.PI;
  cdBottom.position.z = -discThickness / 2;
  cdBottom.name = 'CDDiscBottom';
  const cdRim = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR, outerR, discThickness, 80, 1, true),
    cdEdgeMat
  );
  cdRim.rotation.x = Math.PI / 2;
  const cdHoleRim = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR, innerR, discThickness, 48, 1, true),
    cdEdgeMat
  );
  cdHoleRim.rotation.x = Math.PI / 2;

  cdGroup.add(cdTop, cdBottom, cdRim, cdHoleRim);
  jewelCaseGroup.add(cdGroup);
  jewelCaseGroup.position.set(0, 0.04, 0);
  root.add(jewelCaseGroup);

  // 5. Compact 3D CD Player (CP-01)
  const playerGroup = new THREE.Group();
  playerGroup.name = 'CompactCDPlayer';

  const pW = 3.28, pH = 3.28, pD = 0.46;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xe7e2d9, roughness: 0.42, metalness: 0.14 });
  const bodySideMat = new THREE.MeshStandardMaterial({ color: 0xd5cfc4, roughness: 0.36, metalness: 0.22 });
  const darkChamberMat = new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.48, metalness: 0.22 });
  const metalAccMat = new THREE.MeshStandardMaterial({ color: 0xb9b3a8, roughness: 0.26, metalness: 0.68 });
  const playerBackMat = new THREE.MeshStandardMaterial({
    map: makePlayerBackTexture(),
    roughness: 0.42,
    metalness: 0.2,
  });

  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(pW, pH, pD),
    [bodySideMat, bodySideMat, bodySideMat, bodySideMat, bodyMat, playerBackMat]
  );
  chassis.name = 'PlayerChassis';
  playerGroup.add(chassis);

  const discBayY = 0.16;
  const bayOuterRing = new THREE.Mesh(new THREE.RingGeometry(1.26, 1.34, 72), metalAccMat);
  bayOuterRing.position.set(0, discBayY, pD / 2 + 0.008);
  const bayWell = new THREE.Mesh(new THREE.CircleGeometry(1.26, 72), darkChamberMat);
  bayWell.position.set(0, discBayY, pD / 2 + 0.005);
  bayWell.name = 'PlayerDiscBay';

  const spindleBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 32), metalAccMat);
  spindleBase.rotation.x = Math.PI / 2;
  spindleBase.position.set(0, discBayY, pD / 2 + 0.035);
  const spindleTip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.09, 24),
    new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.3, metalness: 0.4 })
  );
  spindleTip.rotation.x = Math.PI / 2;
  spindleTip.position.set(0, discBayY, pD / 2 + 0.065);
  playerGroup.add(bayOuterRing, bayWell, spindleBase, spindleTip);

  const playerOled = createPlayerOledUpdater();
  playerOled.draw(false, 0, props);
  const oledMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.68, 0.42),
    new THREE.MeshBasicMaterial({ map: playerOled.tex })
  );
  oledMesh.position.set(-0.56, -1.28, pD / 2 + 0.01);
  oledMesh.name = 'PlayerOLED';
  playerGroup.add(oledMesh);

  [0.58, 0.94, 1.3].forEach((bx, idx) => {
    const btnMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.125, 0.055, 24),
      idx === 1
        ? new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.35 })
        : metalAccMat
    );
    btnMesh.rotation.x = Math.PI / 2;
    btnMesh.position.set(bx, -1.28, pD / 2 + 0.025);
    btnMesh.name = idx === 1 ? 'PlayerPlayBtn' : 'PlayerTransportBtn';
    playerGroup.add(btnMesh);
  });

  const ledMat = new THREE.MeshBasicMaterial({ color: 0x57534e });
  const statusLed = new THREE.Mesh(new THREE.CircleGeometry(0.036, 16), ledMat);
  statusLed.position.set(0.36, -1.28, pD / 2 + 0.012);
  playerGroup.add(statusLed);

  const playerDoorPivot = new THREE.Group();
  playerDoorPivot.name = 'PlayerDoorPivot';
  playerDoorPivot.position.set(-pW / 2 + 0.14, discBayY, pD / 2 + 0.095);
  const doorGeom = new THREE.BoxGeometry(2.96, 2.56, 0.028);
  const doorMesh = new THREE.Mesh(
    doorGeom,
    new THREE.MeshPhysicalMaterial({
      color: 0xe6eef6,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      metalness: 0.14,
      reflectivity: 0.95,
      depthWrite: false,
    })
  );
  doorMesh.position.set(1.48, 0, 0);
  doorMesh.renderOrder = 22;
  doorMesh.name = 'PlayerAcrylicDoor';
  doorMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(doorGeom), acrylicEdgeLineMat));
  playerDoorPivot.add(doorMesh);
  playerGroup.add(playerDoorPivot);

  playerGroup.position.set(5.4, 0, -0.8);
  playerGroup.visible = false;
  root.add(playerGroup);

  // ---------- Animation & State Controller ----------
  let currentStage: BlindCDStage = 0;
  let currentPart: BlindCDPartMode = 'all';
  let playing = false;
  let playbackSec = 0;
  let lastOledSec = -1;
  let manualSealPeel: number | null = null;

  const anim = {
    envX: 0,
    envY: 0,
    envZ: 0,
    envRotX: 0,
    envRotY: 0,
    sealPeel: 0,
    sealPeelCurrent: 0,
    caseX: 0,
    caseY: 0.04,
    caseZ: 0,
    lidRotY: 0,
    cdX: 0.16,
    cdY: 0,
    cdZ: 0.008,
    playerX: 5.4,
    playerZ: -0.8,
    playerDoorRotY: 0,
  };

  function syncTargets() {
    if (currentPart === 'envelope') {
      envelopeGroup.visible = true;
      jewelCaseGroup.visible = false;
      playerGroup.visible = false;
      anim.envX = 0;
      anim.envY = 0;
      anim.envZ = 0;
      anim.envRotX = 0;
      anim.envRotY = 0;
      anim.sealPeel = currentStage >= 1 ? 1 : 0;
      return;
    }
    if (currentPart === 'case') {
      envelopeGroup.visible = false;
      playerGroup.visible = false;
      jewelCaseGroup.visible = true;
      jewelCaseGroup.children.forEach((c) => {
        c.visible = true;
      });
      anim.caseX = currentStage >= 3 ? 1.15 : 0;
      anim.caseY = 0;
      anim.caseZ = 0;
      anim.lidRotY = currentStage >= 3 ? -Math.PI * 0.82 : 0;
      anim.cdX = 0.16;
      anim.cdY = 0;
      anim.cdZ = 0.008;
      return;
    }
    if (currentPart === 'cd') {
      envelopeGroup.visible = false;
      playerGroup.visible = false;
      jewelCaseGroup.visible = true;
      jewelCaseGroup.children.forEach((c) => {
        c.visible = c === cdGroup;
      });
      anim.caseX = 0;
      anim.caseY = 0;
      anim.caseZ = 0;
      anim.cdX = 0;
      anim.cdY = 0;
      anim.cdZ = 0;
      return;
    }
    if (currentPart === 'player') {
      envelopeGroup.visible = false;
      jewelCaseGroup.visible = false;
      playerGroup.visible = true;
      anim.playerX = 0;
      anim.playerZ = 0;
      anim.playerDoorRotY = currentStage === 5 ? 0 : -Math.PI * 0.35;
      return;
    }

    // Full assembly
    envelopeGroup.visible = currentStage < 5;
    jewelCaseGroup.visible = true;
    jewelCaseGroup.children.forEach((c) => {
      c.visible = true;
    });
    playerGroup.visible = currentStage >= 5;

    if (currentStage < 5) {
      playing = false;
      ledMat.color.setHex(0x57534e);
    }

    if (currentStage === 0) {
      anim.envX = 0; anim.envY = 0; anim.envZ = 0; anim.envRotX = 0; anim.envRotY = 0;
      anim.sealPeel = 0;
      anim.caseX = 0; anim.caseY = 0.04; anim.caseZ = 0;
      anim.lidRotY = 0;
      anim.cdX = 0.16; anim.cdY = 0; anim.cdZ = 0.008;
    } else if (currentStage === 1) {
      // シールを剥がしている間は CD ケースを封筒内に留め、シールと貫通させない
      anim.envX = 0; anim.envY = 0; anim.envZ = 0; anim.envRotX = 0; anim.envRotY = 0;
      anim.sealPeel = 1;
      anim.caseX = 0; anim.caseY = 0.04; anim.caseZ = 0;
      anim.lidRotY = 0;
      anim.cdX = 0.16; anim.cdY = 0; anim.cdZ = 0.008;
    } else if (currentStage === 2) {
      // CD カバーを上へ配置し、下の封筒に書かれた感想全体も遮られず見える位置にする
      anim.envX = 0; anim.envY = -1.78; anim.envZ = -0.25; anim.envRotX = 0.06; anim.envRotY = 0;
      anim.sealPeel = 1;
      anim.caseX = 0; anim.caseY = 1.55; anim.caseZ = 0.26;
      anim.lidRotY = 0;
      anim.cdX = 0.16; anim.cdY = 0; anim.cdZ = 0.008;
    } else if (currentStage === 3) {
      anim.envX = 0; anim.envY = -4.15; anim.envZ = -1.35; anim.envRotX = 0.28; anim.envRotY = 0;
      anim.sealPeel = 1;
      anim.caseX = 1.25; anim.caseY = 0.15; anim.caseZ = 0.25;
      anim.lidRotY = -Math.PI * 0.82;
      anim.cdX = 0.16; anim.cdY = 0; anim.cdZ = 0.008;
    } else if (currentStage === 4) {
      anim.envX = 0; anim.envY = -4.45; anim.envZ = -1.5; anim.envRotX = 0.3; anim.envRotY = 0;
      anim.sealPeel = 1;
      anim.caseX = 0.55; anim.caseY = 0.05; anim.caseZ = 0;
      anim.lidRotY = -Math.PI * 0.82;
      anim.cdX = 2.12; anim.cdY = 0.12; anim.cdZ = 0.58;
      anim.playerX = 5.4; anim.playerZ = -0.8; anim.playerDoorRotY = -Math.PI * 0.48;
      playerOled.draw(false, 0, props);
    } else {
      anim.envX = 0; anim.envY = -5.6; anim.envZ = -2.0; anim.envRotX = 0.35; anim.envRotY = 0;
      anim.sealPeel = 1;
      anim.caseX = -2.45; anim.caseY = 0; anim.caseZ = -0.95;
      anim.lidRotY = -Math.PI * 0.65;
      anim.playerX = 0.95; anim.playerZ = 0; anim.playerDoorRotY = 0;
      anim.cdX = 0.95 - -2.45;
      anim.cdY = 0.16;
      anim.cdZ = 0.275 - -0.95;
      playing = true;
      ledMat.color.setHex(0xf59e0b);
      playerOled.draw(true, playbackSec, props);
    }
  }

  function replaceMap(mat: THREE.MeshStandardMaterial, tex: THREE.CanvasTexture) {
    if (mat.map) mat.map.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
  }

  function updateProps(nextProps: Partial<BlindCDProps>) {
    props = { ...props, ...nextProps };
    replaceMap(envFrontMat, makeEnvelopeFrontTexture(envBaseImg, props));
    replaceMap(envBackMat, makeEnvelopeBackTexture(props));
    replaceMap(sealFrontMat, makeSealStickerTexture(props));
    replaceMap(backInlayMat, makeBackInlayTexture(props));
    replaceMap(spineInlayMat, makeSpineTextTexture(props));
    replaceMap(frontCoverMat, makeFrontCoverWithTitle(props));
    replaceMap(innerLinerMat, makeLinerNotesTexture(props));
    replaceMap(cdTopMat, makeCDLabelTexture(props));
    playerOled.draw(playing, playbackSec, props);
  }

  function setStage(stage: BlindCDStage) {
    if (stage === 5 && currentStage !== 5) playbackSec = 0;
    currentStage = stage;
    syncTargets();
  }

  function setPart(part: BlindCDPartMode) {
    currentPart = part;
    syncTargets();
  }

  function setPlaying(nextPlaying: boolean) {
    playing = nextPlaying;
    ledMat.color.setHex(playing ? 0xf59e0b : 0x57534e);
    playerOled.draw(playing, playbackSec, props);
  }

  let manualSealBias = 0;
  let sealBiasCurrent = 0;

  function setManualSealPeel(progress: number | null, bias = 0) {
    manualSealPeel = progress === null ? null : Math.max(0, Math.min(1, progress));
    if (manualSealPeel !== null) {
      manualSealBias = Math.max(-1, Math.min(1, bias));
      anim.sealPeelCurrent = manualSealPeel;
      sealBiasCurrent = manualSealBias;
      updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
    }
  }

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  function update(dt: number) {
    const k = Math.min(1, dt * 5.6);

    // 1. 封緘シールを先に剥がし終える（ドラッグ中は指に 1:1 で追従し、自動剥がし終盤でフェードアウト）
    if (manualSealPeel !== null) {
      if (
        Math.abs(anim.sealPeelCurrent - manualSealPeel) > 0.0005 ||
        Math.abs(sealBiasCurrent - manualSealBias) > 0.0005
      ) {
        anim.sealPeelCurrent = manualSealPeel;
        sealBiasCurrent = manualSealBias;
        updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
      }
      const dragFade =
        manualSealPeel <= 0.78 ? 1 : Math.max(0.2, 1 - (manualSealPeel - 0.78) / 0.25);
      sealFrontMat.opacity = dragFade;
      sealGlueMat.opacity = dragFade;
      sealGroup.visible = true;
    } else {
      const targetBias = anim.sealPeel === 0 ? 0 : manualSealBias;
      if (
        Math.abs(anim.sealPeelCurrent - anim.sealPeel) > 0.0005 ||
        Math.abs(sealBiasCurrent - targetBias) > 0.0005
      ) {
        anim.sealPeelCurrent = lerp(anim.sealPeelCurrent, anim.sealPeel, Math.min(1, dt * 7.2));
        sealBiasCurrent = lerp(sealBiasCurrent, targetBias, Math.min(1, dt * 7.2));
        updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
      }
      const sealFade =
        anim.sealPeelCurrent <= 0.65
          ? 1
          : Math.max(0, 1 - (anim.sealPeelCurrent - 0.65) / 0.32);
      sealFrontMat.opacity = sealFade;
      sealGlueMat.opacity = sealFade;
      sealGroup.visible = sealFade > 0.01;
    }

    // 2. シールが十分剥がれるまで CD ケースの垂直取り出しを待つ
    const sealCleared = currentStage === 0 || anim.sealPeelCurrent >= 0.82;
    const targetEnvY = sealCleared ? anim.envY : 0;
    const targetCaseY = sealCleared ? anim.caseY : 0.04;

    envelopeGroup.position.x = lerp(envelopeGroup.position.x, anim.envX, k);
    envelopeGroup.position.y = lerp(envelopeGroup.position.y, targetEnvY, k);
    jewelCaseGroup.position.x = lerp(jewelCaseGroup.position.x, anim.caseX, k);
    jewelCaseGroup.position.y = lerp(jewelCaseGroup.position.y, targetCaseY, k);

    // 3. CD ケースの下端（caseY - 1.425）が封筒の上口（envY + 1.74）を完全に抜けるまでは
    //    Z 軸移動と X 軸チルトを 0 に保ち、封筒の前面・背面を貫通させない
    const verticalSeparation = jewelCaseGroup.position.y - envelopeGroup.position.y;
    const clearT =
      currentPart === 'all' && currentStage >= 1 && currentStage <= 2
        ? Math.max(0, Math.min(1, (verticalSeparation - 3.22) / 0.24))
        : 1;

    envelopeGroup.position.z = lerp(envelopeGroup.position.z, anim.envZ * clearT, k);
    envelopeGroup.rotation.x = lerp(envelopeGroup.rotation.x, anim.envRotX * clearT, k);
    envelopeGroup.rotation.y = lerp(envelopeGroup.rotation.y, anim.envRotY, k);
    jewelCaseGroup.position.z = lerp(jewelCaseGroup.position.z, anim.caseZ * clearT, k);

    lidPivot.rotation.y = lerp(lidPivot.rotation.y, anim.lidRotY, k);

    cdGroup.position.x = lerp(cdGroup.position.x, anim.cdX, k);
    cdGroup.position.y = lerp(cdGroup.position.y, anim.cdY, k);
    cdGroup.position.z = lerp(cdGroup.position.z, anim.cdZ, k);

    playerGroup.position.x = lerp(playerGroup.position.x, anim.playerX, k);
    playerGroup.position.z = lerp(playerGroup.position.z, anim.playerZ, k);
    playerDoorPivot.rotation.y = lerp(playerDoorPivot.rotation.y, anim.playerDoorRotY, k);

    if (currentPart === 'all' && currentStage === 5 && playing) {
      cdGroup.rotation.z -= dt * 1.9;
      playbackSec += dt;
      const whole = Math.floor(playbackSec);
      if (whole !== lastOledSec) {
        lastOledSec = whole;
        playerOled.draw(true, whole, props);
      }
    } else if ((currentPart === 'all' && currentStage === 4) || currentPart === 'cd') {
      cdGroup.rotation.z -= dt * 0.5;
    }
  }

  function dispose() {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => {
          if ('map' in m && m.map) (m.map as THREE.Texture).dispose();
          m.dispose();
        });
      } else if (mat) {
        if ('map' in mat && mat.map) (mat.map as THREE.Texture).dispose();
        mat.dispose();
      }
    });
  }

  syncTargets();

  return {
    root,
    envelopeGroup,
    sealGroup,
    jewelCaseGroup,
    lidPivot,
    cdGroup,
    playerGroup,
    playerDoorPivot,
    setStage,
    setPart,
    setPlaying,
    setManualSealPeel,
    updateProps,
    update,
    getStage: () => currentStage,
    getPart: () => currentPart,
    isPlaying: () => playing,
    dispose,
  };
}
