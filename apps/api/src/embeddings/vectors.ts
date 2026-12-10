import { halfToNumber } from "db";

/**
 * ベクトルとバイト列の変換。D1 と Turso の BLOB に入れるときに使う。
 */

/** number（IEEE 754 倍精度）を IEEE 754 半精度（16bit）にする。丸めは最近接偶数。 */
const toHalf = (value: number, view: DataView) => {
  view.setFloat64(0, value, false);
  const hi = view.getUint32(0, false);
  const lo = view.getUint32(4);
  const sign = (hi >>> 16) & 0x80_00;
  const exp = (hi >>> 20) & 0x7_ff;
  const mantHi = hi & 0xf_ff_ff;
  if (exp === 0x7_ff) {
    return sign | 0x7c_00 | (Number.isNaN(value) ? 0x02_00 : 0);
  }
  const e = exp - 1023 + 15;
  if (e >= 0x1f) {
    return sign | 0x7c_00;
  }
  if (e <= 0) {
    if (e < -10) {
      return sign;
    }
    const sigHi = mantHi | 0x10_00_00;
    const shift = 11 - e;
    const frac = sigHi >>> shift;
    const roundBit = (sigHi >>> (shift - 1)) & 1;
    const sticky = (sigHi & ((1 << (shift - 1)) - 1)) !== 0 || lo !== 0;
    return sign | (frac + (roundBit !== 0 && (sticky || (frac & 1) !== 0) ? 1 : 0));
  }
  const frac = mantHi >>> 10;
  const roundUp =
    ((mantHi >>> 9) & 1) !== 0 && ((mantHi & 0x1_ff) !== 0 || lo !== 0 || (frac & 1) !== 0);
  return sign | (((e << 10) | frac) + (roundUp ? 1 : 0));
};

/** ベクトルを半精度のバイト列（リトルエンディアン、2 バイト × 次元数）にする。 */
export function encodeHalf(vector: ArrayLike<number>) {
  const bytes = new Uint8Array(vector.length * 2);
  const view = new DataView(bytes.buffer);
  const f64View = new DataView(new ArrayBuffer(8));
  for (let i = 0; i < vector.length; i++) {
    view.setUint16(i * 2, toHalf(vector[i] ?? 0, f64View), true);
  }
  return bytes;
}

/** encodeHalf の逆。 */
export function decodeHalf(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Float32Array.from({ length: Math.floor(bytes.byteLength / 2) }, (_, i) =>
    halfToNumber(view.getUint16(i * 2, true)),
  );
}

/** Float32Array をバイト列にする（コピーしない）。 */
export const float32Bytes = (vector: Float32Array) =>
  new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength);

/** バイト列を Float32Array にする。byteOffset が 4 の倍数とは限らないので、コピーしてから読む。 */
export const bytesToFloat32 = (bytes: Uint8Array) => new Float32Array(new Uint8Array(bytes).buffer);

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export const fromHex = (hex: string) =>
  Uint8Array.from({ length: hex.length / 2 }, (_, i) =>
    Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16),
  );
