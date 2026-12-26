import { PlaneGeometry } from "three";
import type { Ray } from "three";

/** ブラインド CD の封筒の大きさ（ワールド単位）。 */
export const BLIND_CD_ENVELOPE_SIZE = { width: 3.6, height: 3.48 };

function smoothstep(e0: number, e1: number, val: number): number {
  const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * 封筒の面が、中央の板からどれだけ前（背面なら後ろ）へふくらむか。u, v は面の左下 (0, 0)・右上 (1, 1) の位置。
 * 左右と下端は z = 0 にぴったり閉じ、上端だけが開く。形を作るときと、指の当たり判定の両方で使う。
 */
function envelopeBulge(u: number, v: number): number {
  const leftEase = Math.pow(smoothstep(0.0, 0.075, u), 0.72);
  const rightEase = Math.pow(smoothstep(0.0, 0.075, 1.0 - u), 0.72);
  const botEase = Math.pow(smoothstep(0.0, 0.09, v), 0.72);
  const seamMask = leftEase * rightEase * botEase;
  const topMouth = 0.94 + 0.06 * Math.cos(Math.max(0, (v - 0.85) / 0.15) * Math.PI * 0.5);
  const crown = 0.032 * Math.max(0, Math.sin(u * Math.PI)) * Math.max(0, Math.sin(v * Math.PI));
  return 0.203 * seamMask * topMouth + crown * seamMask;
}

/** 封筒の前面の上端にある親指くぼみで、点が下へずれる量。上端の中央ほど深い。 */
function envelopeNotchDrop(u: number, v: number): number {
  const distFromMidX = Math.abs(u - 0.5);
  if (v <= 0.88 || distFromMidX >= 0.22) {
    return 0;
  }
  const notch = Math.cos((distFromMidX / 0.22) * Math.PI * 0.5);
  const topWeight = (v - 0.88) / 0.12;
  return notch * topWeight * 0.1;
}

/** 封筒の 1 枚の面（前面 sideSign = 1、背面 sideSign = -1）を、ふっくらした紙の厚みと上端の親指くぼみ付きで作る。 */
export function createPillowyEnvelopeGeometry(
  w: number,
  h: number,
  sideSign: 1 | -1,
  segments: { width: number; height: number } = { width: 48, height: 44 },
  innerInset = 0,
): PlaneGeometry {
  const geom = new PlaneGeometry(w, h, segments.width, segments.height);
  const pos = geom.attributes.position;
  if (!pos) {
    return geom;
  }

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = Math.max(0, Math.min(1, (x + w / 2) / w));
    const v = Math.max(0, Math.min(1, (y + h / 2) / h));

    const z = sideSign * Math.max(0, envelopeBulge(u, v) - innerInset);
    const ny = sideSign > 0 ? y - envelopeNotchDrop(u, v) : y;
    pos.setXYZ(i, x, ny, z);
  }

  const idx = geom.index;
  const uv = geom.attributes.uv;
  if (sideSign < 0 && idx && uv) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, 1.0 - uv.getX(i));
    }
  }

  geom.computeVertexNormals();
  return geom;
}

/** 封筒の前面がいちばんふくらんだところの z（中央の板から）。 */
const ENVELOPE_MAX_BULGE = envelopeBulge(0.5, 0.5);
/** 交点を挟み込んで半分に絞る回数。2^-14 まで絞れば、ずれは 0.0001 より小さい。 */
const ENVELOPE_HIT_STEPS = 14;

/** 封筒の座標で、封筒の前面上の点。u, v は面の左下 (0, 0)・右上 (1, 1) の位置で、外形の外では 0〜1 を超える。 */
export type BlindCdEnvelopePoint = { x: number; y: number; u: number; v: number };

/** 視線（封筒の座標）が z の高さの平面と交わる点。視線が封筒の前から奥へ向かっていなければ null。 */
function pointAtZ(ray: Ray, z: number): { x: number; y: number } | null {
  const dz = ray.direction.z;
  if (dz > -1e-6) {
    return null;
  }
  const t = (z - ray.origin.z) / dz;
  if (t < 0) {
    return null;
  }
  return { x: ray.origin.x + ray.direction.x * t, y: ray.origin.y + ray.direction.y * t };
}

/**
 * 視線（封筒の座標に直したもの）が封筒の前面と交わる点を、形を作る式から求める。
 * 三角形を総当たりで調べるレイキャストと違い、式を十数回計算するだけで済む。
 * 面はいちばんふくらんだ高さと中央の板（z = 0）の間にあるので、その間で視線が面の上から下へ抜ける点を、挟み込んで絞る。
 * 外形の外でも点を返すので、内外は呼び出し側が u, v で調べる。親指くぼみは考えない（くぼみの奥には背面の紙が見える）。
 */
export function intersectBlindCdEnvelopeFront(
  ray: Ray,
  w: number,
  h: number,
): BlindCdEnvelopePoint | null {
  const dz = ray.direction.z;
  if (dz > -1e-6) {
    return null;
  }
  const pointAt = (t: number): BlindCdEnvelopePoint => {
    const x = ray.origin.x + ray.direction.x * t;
    const y = ray.origin.y + ray.direction.y * t;
    return { x, y, u: (x + w / 2) / w, v: (y + h / 2) / h };
  };
  // 視線の高さが面より上にあるか
  const isAbove = (t: number): boolean => {
    const p = pointAt(t);
    const bulge = envelopeBulge(Math.max(0, Math.min(1, p.u)), Math.max(0, Math.min(1, p.v)));
    return ray.origin.z + dz * t > bulge;
  };
  // near は面より上（いちばんふくらんだ高さ）、far は面より下（中央の板）
  let near = Math.max(0, (ENVELOPE_MAX_BULGE + 0.001 - ray.origin.z) / dz);
  let far = -ray.origin.z / dz;
  if (far < 0) {
    return null;
  }
  for (let i = 0; i < ENVELOPE_HIT_STEPS; i++) {
    const mid = (near + far) / 2;
    if (isAbove(mid)) {
      near = mid;
    } else {
      far = mid;
    }
  }
  return pointAt((near + far) / 2);
}

/** 剥がしていない封緘シールの寸法（封筒の座標）。 */
const SEAL_TOP_GAP = 0.012;
const SEAL_FRONT_Z = 0.232;
const SEAL_BACK_Z = -0.232;
const SEAL_FRONT_LEN = 0.52;
const SEAL_BACK_LEN = 0.48;
const SEAL_HALF_W = 0.24;
const SEAL_ARCH_RISE = 0.055;

/**
 * 視線（封筒の座標）が、剥がしていないシールの上端の折り返しに当たるか。
 * 折り返しは x 軸に沿った楕円柱の上半分（z = a cosθ, y = topEdgeY + b sinθ）で、updateSealGeometry と同じ形。
 */
function hitsSealArch(ray: Ray, topEdgeY: number): boolean {
  const a = (SEAL_FRONT_Z - SEAL_BACK_Z) / 2;
  const b = SEAL_ARCH_RISE;
  const oz = ray.origin.z / a;
  const dz = ray.direction.z / a;
  const oy = (ray.origin.y - topEdgeY) / b;
  const dy = ray.direction.y / b;
  const qa = dz * dz + dy * dy;
  const qb = 2 * (oz * dz + oy * dy);
  const qc = oz * oz + oy * oy - 1;
  const disc = qb * qb - 4 * qa * qc;
  if (qa === 0 || disc < 0) {
    return false;
  }
  const sq = Math.sqrt(disc);
  return [(-qb - sq) / (2 * qa), (-qb + sq) / (2 * qa)].some((t) => {
    const x = ray.origin.x + ray.direction.x * t;
    const y = ray.origin.y + ray.direction.y * t;
    return t >= 0 && y >= topEdgeY && Math.abs(x) <= SEAL_HALF_W;
  });
}

/** 視線（封筒の座標）が、剥がしていない封緘シールの前面か、上端の折り返しに当たるか。 */
export function hitsBlindCdSealAtRest(ray: Ray, envH: number): boolean {
  const topEdgeY = envH / 2 + SEAL_TOP_GAP;
  const p = pointAtZ(ray, SEAL_FRONT_Z);
  if (p && Math.abs(p.x) <= SEAL_HALF_W && p.y >= topEdgeY - SEAL_FRONT_LEN && p.y <= topEdgeY) {
    return true;
  }
  return hitsSealArch(ray, topEdgeY);
}

/**
 * 封緘シールの形を、剥がした量 peelProgress（0〜1）と斜めに引く向き peelBias（-1〜1）から作り直す。
 * 紙を伸ばさず（弧長を保ったまま）斜めの折り目で丸めてめくり、剥がし切ると引いた向きへ抜ける。
 */
export function updateSealGeometry(
  geom: PlaneGeometry,
  peelProgress: number,
  envH: number,
  peelBias = 0,
): void {
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  if (!pos || !uv) {
    return;
  }
  const topEdgeY = envH / 2 + SEAL_TOP_GAP;
  const frontZ = SEAL_FRONT_Z;
  const backZ = SEAL_BACK_Z;
  const frontLen = SEAL_FRONT_LEN;
  const backLen = SEAL_BACK_LEN;
  const halfW = SEAL_HALF_W;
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

    let x: number;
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
        y = topEdgeY + Math.sin(angle) * SEAL_ARCH_RISE + detachShiftY;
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
