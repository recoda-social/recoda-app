/**
 * This oracle owns vector byte encoding/decoding and embedding projection for Recoda,
 * checked against IEEE 754 binary16 round-to-nearest-even math, ArrayBuffer view
 * aliasing rules, and stored transform matrix constraints.
 * It owns `src/embeddings/vectors.ts` and `src/embeddings/transform.ts`.
 *
 * ```ts
 * encodeHalf(vector)               // → IEEE 754 binary16 LE bytes directly from binary64 (roundTiesToEven, no sticky-bit loss)
 * decodeHalf(bytes)                // → Float32Array decoding floor(bytes.byteLength / 2) halfs, honoring byteOffset
 * float32Bytes(vector)             // → zero-copy Uint8Array view over vector's byteOffset..byteOffset+byteLength
 * bytesToFloat32(bytes)            // → copied Float32Array safe for unaligned byteOffset
 * toHex(bytes) / fromHex(hex)      // → lowercase hex string and byte-for-byte inverse (case-insensitive on decode)
 * loadTransform({ db, model })     // → { model, a, b } | null | EmbeddingTransformError (including non-multiple-of-4 BLOBs)
 * project(transform, x)            // → { z: Ax + b, norm: ||z||_2 }
 * ```
 *
 * Why can half-precision encoding drop small values or mis-round doubles? Shifting
 * a Float32 mantissa right before rounding discards sticky bits in subnormals, and
 * converting binary64 through `Float32Array` double-rounds values near ties or `65520`.
 * And why can `loadTransform` throw? Passing corrupt DB blobs whose length is not a
 * multiple of 4 into `bytesToFloat32` throws `RangeError` before the length check runs.
 *
 * The laws:
 * - P1 (IEEE 754 binary16): For any number (normals, subnormals across all exponents,
 *   sticky-bit boundaries, binary64 double-rounding midpoints, `65520` overflow, `±0`,
 *   `±Infinity`, `NaN`, sparse `ArrayLike`), `encodeHalf` matches exact binary64-to-binary16
 *   round-to-nearest-even, and `decodeHalf` inverts all 65,536 uint16 bit patterns while
 *   honoring `byteOffset` and truncating odd trailing tag bytes.
 * - P2 (Float32 and hex views): `float32Bytes` returns a zero-copy byte view of the
 *   slice; `bytesToFloat32` copies unaligned slices into an independent `Float32Array`;
 *   `toHex` / `fromHex` round-trip arbitrary bytes in lowercase/uppercase hex.
 * - P3 (Transform load & project): `loadTransform` returns `null` when absent, exact
 *   matrices when sizes match, `EmbeddingTransformError` (never throws) on DB failure or
 *   any size mismatch (including non-multiple-of-4 byte lengths), and `project` matches
 *   `Ax + b` and its Euclidean norm.
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { embeddingTransforms } from "db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_INPUT_DIMENSIONS } from "db/constants";
import fc from "fast-check";
import { project } from "../../src/embeddings/transform.ts";
import {
  bytesToFloat32,
  decodeHalf,
  encodeHalf,
  float32Bytes,
  fromHex,
  toHex,
} from "../../src/embeddings/vectors.ts";
import type { Database } from "../../src/lib/db.ts";
import { createTestDb } from "../helpers/db.ts";

const AUTHORITY =
  "apps/api/src/embeddings/vectors.ts; apps/api/src/embeddings/transform.ts; " +
  "apps/api/tests/embeddings/embed-posts.test.ts; AGENTS.md (errore); IEEE 754 binary16 roundTiesToEven. " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: encodeHalf must round directly from binary64 with sticky bits, and loadTransform must return EmbeddingTransformError on non-multiple-of-4 BLOBs.";

const SEEDS = [20_261_208];
const P1 = "P1 IEEE 754 binary16 encode/decode";
const P2 = "P2 float32 and hex byte round-trip";
const P3 = "P3 loadTransform and project";

// --- Independent IEEE 754 binary16 mathematical reference (no bit shifting shared with production) ---

const HALF_FINITE: Array<number> = Array.from({ length: 0x7c_00 }, (_, h) => {
  const exp = Math.floor(h / 1024);
  const frac = h % 1024;
  return exp === 0 ? frac * 2 ** -24 : (1024 + frac) * 2 ** (exp - 25);
});

function modelDecodeHalfBits(h: number): number {
  const sign = h >= 0x80_00 ? -1 : 1;
  const mag = h % 0x80_00;
  if (mag < 0x7c_00) {
    return sign * (HALF_FINITE[mag] ?? 0);
  }
  if (mag === 0x7c_00) {
    return sign * Number.POSITIVE_INFINITY;
  }
  return Number.NaN;
}

interface HalfBits {
  isNaN: boolean;
  sign: number;
  bits: number;
}

function isHalfBitsList(value: unknown): value is Array<HalfBits> {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        "isNaN" in item &&
        typeof item.isNaN === "boolean" &&
        "sign" in item &&
        typeof item.sign === "number" &&
        "bits" in item &&
        typeof item.bits === "number",
    )
  );
}

interface EncodedObservation {
  byteLength: number;
  bits: Array<number>;
  back: Array<FloatToken>;
}

function isFloatToken(value: unknown): value is FloatToken {
  if (typeof value !== "object" || value === null || !("kind" in value)) {
    return false;
  }
  if (value.kind === "-0") {
    return true;
  }
  if (value.kind === "nan" || value.kind === "inf") {
    return "sign" in value && typeof value.sign === "number";
  }
  return value.kind === "num" && "value" in value && typeof value.value === "number";
}

function isEncodedObservation(value: unknown): value is EncodedObservation {
  return (
    typeof value === "object" &&
    value !== null &&
    "byteLength" in value &&
    typeof value.byteLength === "number" &&
    "bits" in value &&
    Array.isArray(value.bits) &&
    value.bits.every((n: unknown) => typeof n === "number") &&
    "back" in value &&
    Array.isArray(value.back) &&
    value.back.every((t: unknown) => isFloatToken(t))
  );
}

/** Copies `items` into a holey number array: `undefined` entries stay unset (read back as undefined). */
function toSparseNumbers(items: ReadonlyArray<number | undefined>): Array<number> {
  const out: Array<number> = [];
  out.length = items.length;
  for (const [i, v] of items.entries()) {
    if (v !== undefined) {
      out[i] = v;
    }
  }
  return out;
}

function modelEncodeHalfBits(value: number): HalfBits {
  if (Number.isNaN(value)) {
    const f64 = new ArrayBuffer(8);
    const dv = new DataView(f64);
    dv.setFloat64(0, value, false);
    const sign = (dv.getUint8(0) & 0x80) !== 0 ? 0x80_00 : 0;
    return { isNaN: true, sign, bits: sign | 0x7e_00 };
  }
  const sign = value < 0 || Object.is(value, -0) ? 0x80_00 : 0;
  const abs = Math.abs(value);
  if (!Number.isFinite(abs) || abs >= 65_520) {
    return { isNaN: false, sign, bits: sign | 0x7c_00 };
  }
  let lo = 0;
  let hi = HALF_FINITE.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if ((HALF_FINITE[mid] ?? 0) <= abs) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  const vLo = HALF_FINITE[lo] ?? 0;
  const vHi = HALF_FINITE[lo + 1];
  if (vHi === undefined) {
    return { isNaN: false, sign, bits: sign | lo };
  }
  const dLo = abs - vLo;
  const dHi = vHi - abs;
  const nearest = dLo < dHi ? lo : dHi < dLo ? lo + 1 : lo % 2 === 0 ? lo : lo + 1;
  return { isNaN: false, sign, bits: sign | nearest };
}

type FloatToken =
  | { kind: "nan"; sign: number }
  | { kind: "inf"; sign: number }
  | { kind: "-0" }
  | { kind: "num"; value: number };

function tokenizeFloat(n: number): FloatToken {
  if (Number.isNaN(n)) {
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setFloat64(0, n, false);
    return { kind: "nan", sign: (dv.getUint8(0) & 0x80) !== 0 ? 1 : 0 };
  }
  if (!Number.isFinite(n)) {
    return { kind: "inf", sign: n < 0 ? 1 : 0 };
  }
  if (Object.is(n, -0)) {
    return { kind: "-0" };
  }
  return { kind: "num", value: n };
}

function makeNegNaN(): number {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, 0x00_00_00_01, true);
  dv.setUint32(4, 0xff_f8_00_00, true);
  return dv.getFloat64(0, true);
}

function makeF64(hi: number, lo: number): number {
  const buf = new ArrayBuffer(8);
  const dv = new DataView(buf);
  dv.setUint32(0, hi >>> 0, false);
  dv.setUint32(4, lo >>> 0, false);
  return dv.getFloat64(0, false);
}

// =====================================================================
// Property 1: IEEE 754 binary16 encodeHalf / decodeHalf (incl. toHalf)
// =====================================================================

type HalfHist =
  | { kind: "values"; values: Array<number> }
  | { kind: "sparse"; items: Array<number | undefined> }
  | { kind: "sweep-all-u16" }
  | {
      kind: "decode-slice";
      halfBits: Array<number>;
      byteOffset: number;
      trailingTag: number | null;
    };

const stickySubnormals = Array.from({ length: 11 }, (_, idx) => {
  const e = idx - 10;
  const exp = e + 127 - 15;
  const shift = 1 - e;
  const bits = ((exp << 23) | ((0x10_00 << shift) | 1)) >>> 0;
  const f32 = new Float32Array(1);
  new DataView(f32.buffer).setUint32(0, bits, true);
  return f32[0] ?? 0;
});

const interestingDoubles: Array<number> = [
  0,
  -0,
  1,
  -1,
  0.5,
  -0.5,
  2 ** -24,
  -(2 ** -24),
  2 ** -25,
  -(2 ** -25),
  2 ** -25 + 2 ** -60,
  -(2 ** -25 + 2 ** -60),
  2 ** -26,
  2 ** -14 - 2 ** -25,
  2 ** -14 - 2 ** -26,
  2 ** -14,
  1 + 2 ** -11,
  1 + 2 ** -11 + 2 ** -50,
  1 + 2 ** -11 - 2 ** -50,
  1 + 3 * 2 ** -11,
  1 + 3 * 2 ** -11 - 2 ** -50,
  // Exact binary64 tie where only `lo` has a sticky bit (tests both normal & subnormal lo !== 0)
  makeF64(0x3f_f0_08_00, 1), // 1 + 2^-11 + 2^-52 (normal, only lo bit set)
  makeF64(0x3e_60_00_00, 1), // 2^-25 + 2^-77? wait exp=1023-25=998=0x3e6: 2^-25 + 2^-77 (subnormal, only lo bit set)
  makeF64(0x3f_00_04_00, 1), // e=0 subnormal midpoint with only lo bit set (shift=11, roundBit at 2^10=0x400, frac=0 even)
  65_504,
  -65_504,
  65_519,
  65_520 - 2 ** -20,
  -(65_520 - 2 ** -20),
  65_520,
  -65_520,
  65_600,
  -65_600,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  Number.NaN,
  makeNegNaN(),
  Number.MIN_VALUE,
  -Number.MIN_VALUE,
  Number.MAX_VALUE,
  -Number.MAX_VALUE,
  ...stickySubnormals,
  ...stickySubnormals.map((v) => -v),
];

const halfHistArb: fc.Arbitrary<HalfHist> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("values" as const),
      values: fc.array(
        fc.oneof(
          fc.constantFrom(...interestingDoubles),
          fc.float({ noDefaultInfinity: false, noNaN: false }),
          fc.double({ noNaN: false }),
        ),
        { minLength: 0, maxLength: 32 },
      ),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("sparse" as const),
      items: fc.array(
        fc.option(
          fc.constantFrom(
            0,
            1,
            -2.5,
            65_504,
            -0,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY,
            Number.NaN,
          ),
          { nil: undefined },
        ),
        {
          minLength: 1,
          maxLength: 8,
        },
      ),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant("sweep-all-u16" as const),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant("decode-slice" as const),
      halfBits: fc.array(
        fc.oneof(
          fc.constantFrom(
            0x00_00,
            0x80_00,
            0x00_01,
            0x03_ff,
            0x04_00,
            0x3c_00,
            0x7b_ff,
            0x7c_00,
            0xfc_00,
            0x7e_00,
          ),
          fc.integer({ min: 0, max: 0xff_ff }),
        ),
        { minLength: 0, maxLength: 10 },
      ),
      byteOffset: fc.integer({ min: 0, max: 5 }),
      trailingTag: fc.option(fc.constantFrom(0x05, 0xaa, 0x00), { nil: null }),
    }),
  },
);

const p1States = [
  "subnormal sticky bits",
  "binary64 double rounding",
  "specials and sparse",
  "all 65536 patterns",
  "unaligned slice with tag",
] as const;

oracleProperty({
  id: "vectors/half-precision",
  owns: ["src/embeddings/vectors.ts#encodeHalf", "src/embeddings/vectors.ts#decodeHalf"],
  law: {
    statement:
      "encodeHalf converts any ArrayLike<number> from binary64 to IEEE 754 binary16 LE bytes via roundTiesToEven, and decodeHalf inverts all 65,536 bit patterns while honoring byteOffset and truncating trailing odd tag bytes.",
    authority: AUTHORITY,
    limits:
      "Uses JavaScript number (IEEE 754 binary64) semantics; non-canonical NaNs normalize payload while preserving sign.",
  },
  histories: {
    arbitrary: halfHistArb,
    states: [...p1States],
    runs: 120,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "subnormal sticky bits across all e",
        enters: ["subnormal sticky bits"],
        build: (): HalfHist => ({
          kind: "values",
          values: [
            ...stickySubnormals,
            ...stickySubnormals.map((v) => -v),
            makeF64(0x3e_60_00_00, 1),
            makeF64(0x3f_00_04_00, 1),
          ],
        }),
      },
      {
        name: "binary64 double rounding boundaries",
        enters: ["binary64 double rounding"],
        build: (): HalfHist => ({
          kind: "values",
          values: [
            1 + 2 ** -11 + 2 ** -50,
            1 + 2 ** -11 - 2 ** -50,
            1 + 3 * 2 ** -11 - 2 ** -50,
            2 ** -25 + 2 ** -60,
            65_520 - 2 ** -20,
            -(65_520 - 2 ** -20),
            65_520,
            65_600,
            -65_600,
            makeF64(0x3f_f0_08_00, 1),
          ],
        }),
      },
      {
        name: "specials overflow underflow and sparse",
        enters: ["specials and sparse"],
        build: (): HalfHist => ({
          kind: "sparse",
          items: [
            undefined,
            -0,
            Number.POSITIVE_INFINITY,
            Number.NEGATIVE_INFINITY,
            Number.NaN,
            undefined,
          ],
        }),
      },
      {
        name: "exhaustive 65536 half patterns",
        enters: ["all 65536 patterns"],
        build: (): HalfHist => ({ kind: "sweep-all-u16" }),
      },
      {
        name: "offset byte slice with trailing odd tag",
        enters: ["unaligned slice with tag"],
        build: (): HalfHist => ({
          kind: "decode-slice",
          halfBits: [0x00_00, 0x80_00, 0x00_01, 0x3c_00, 0x7b_ff, 0x7c_00, 0xfc_00, 0x7e_00],
          byteOffset: 3,
          trailingTag: 0x05,
        }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "sweep-all-u16") {
      out.push("all 65536 patterns");
    }
    if (h.kind === "sparse") {
      out.push("specials and sparse");
    }
    if (h.kind === "decode-slice" && h.byteOffset > 0 && h.trailingTag !== null) {
      out.push("unaligned slice with tag");
    }
    if (h.kind === "values") {
      if (
        h.values.some((v) => Number.isFinite(v) && Math.abs(v) > 2 ** -25 && Math.abs(v) < 2 ** -14)
      ) {
        out.push("subnormal sticky bits");
      }
      if (h.values.some((v) => v === 1 + 2 ** -11 + 2 ** -50 || v === 65_520 - 2 ** -20)) {
        out.push("binary64 double rounding");
      }
    }
    return out;
  },
  model: (h: HalfHist) => {
    if (h.kind === "values") {
      return h.values.map((v) => modelEncodeHalfBits(v));
    }
    if (h.kind === "sparse") {
      return h.items.map((v) => modelEncodeHalfBits(v ?? 0));
    }
    if (h.kind === "decode-slice") {
      return h.halfBits.map((bits) => tokenizeFloat(modelDecodeHalfBits(bits)));
    }
    return { count: 65_536 };
  },
  driver: (h: HalfHist, observe) => {
    try {
      if (h.kind === "sweep-all-u16") {
        const allBytes = new Uint8Array(65_536 * 2);
        const dv = new DataView(allBytes.buffer);
        for (let bits = 0; bits <= 0xff_ff; bits++) {
          dv.setUint16(bits * 2, bits, true);
        }
        const decoded = decodeHalf(allBytes);
        const reencoded = encodeHalf(decoded);
        const reDv = new DataView(reencoded.buffer);
        const decodeMismatches: Array<number> = [];
        const roundtripMismatches: Array<number> = [];
        for (let bits = 0; bits <= 0xff_ff; bits++) {
          const exp = modelDecodeHalfBits(bits);
          const got = decoded[bits] ?? Number.NaN;
          const okDecode = Number.isNaN(exp) ? Number.isNaN(got) : Object.is(got, exp);
          if (!okDecode && decodeMismatches.length < 10) {
            decodeMismatches.push(bits);
          }
          const reBits = reDv.getUint16(bits * 2, true);
          if (Number.isNaN(exp)) {
            if (!Number.isNaN(modelDecodeHalfBits(reBits)) && roundtripMismatches.length < 10) {
              roundtripMismatches.push(bits);
            }
          } else if (reBits !== bits && roundtripMismatches.length < 10) {
            roundtripMismatches.push(bits);
          }
        }
        observe("sweep", {
          decodedLen: decoded.length,
          reencodedLen: reencoded.byteLength,
          decodeMismatches,
          roundtripMismatches,
        });
        return;
      }

      if (h.kind === "decode-slice") {
        const payloadLen = h.halfBits.length * 2 + (h.trailingTag === null ? 0 : 1);
        const backing = new Uint8Array(h.byteOffset + payloadLen + 3);
        backing.fill(0xff);
        const dv = new DataView(backing.buffer);
        for (let i = 0; i < h.halfBits.length; i++) {
          dv.setUint16(h.byteOffset + i * 2, h.halfBits[i] ?? 0, true);
        }
        if (h.trailingTag !== null) {
          backing[h.byteOffset + h.halfBits.length * 2] = h.trailingTag;
        }
        const slice = backing.subarray(h.byteOffset, h.byteOffset + payloadLen);
        const decoded = decodeHalf(slice);
        observe(
          "decoded",
          Array.from(decoded, (n) => tokenizeFloat(n)),
        );
        return;
      }

      const input: ArrayLike<number> = h.kind === "sparse" ? toSparseNumbers(h.items) : h.values;
      const encoded = encodeHalf(input);
      const dv = new DataView(encoded.buffer, encoded.byteOffset, encoded.byteLength);
      const outBits = Array.from({ length: input.length }, (_, i) => dv.getUint16(i * 2, true));
      const back = decodeHalf(encoded);
      observe("encoded", {
        byteLength: encoded.byteLength,
        bits: outBits,
        back: Array.from(back, (n) => tokenizeFloat(n)),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P1);
    }
    if (h.kind === "sweep-all-u16") {
      const s = trace.find((o) => o.checkpoint === "sweep")?.value;
      if (!s) {
        return violation("sweep", "missing sweep observation", P1);
      }
      return (
        differs("sweep", P1, s, {
          decodedLen: 65_536,
          reencodedLen: 131_072,
          decodeMismatches: [],
          roundtripMismatches: [],
        }) ?? pass
      );
    }

    if (h.kind === "decode-slice") {
      const obs = trace.find((o) => o.checkpoint === "decoded")?.value;
      return differs("decoded", P1, obs, owed) ?? pass;
    }

    const obs = trace.find((o) => o.checkpoint === "encoded")?.value;
    if (!obs) {
      return violation("encoded", "missing encoded observation", P1);
    }
    if (!isEncodedObservation(obs)) {
      return violation("encoded", "malformed encoded observation", P1);
    }
    if (!isHalfBitsList(owed)) {
      return violation("encoded", "model owed no binary16 bit list", P1);
    }
    const expectedList = owed;
    if (obs.byteLength !== expectedList.length * 2 || obs.bits.length !== expectedList.length) {
      return violation("encoded", "unexpected byteLength", P1, {
        actual: obs.byteLength,
        expected: expectedList.length * 2,
      });
    }
    for (let i = 0; i < expectedList.length; i++) {
      const gotBits = obs.bits[i] ?? -1;
      const exp = expectedList[i];
      if (exp.isNaN) {
        const okNaN = (gotBits & 0x7c_00) === 0x7c_00 && (gotBits & 0x03_ff) !== 0;
        const okSign = (gotBits & 0x80_00) === exp.sign;
        if (!okNaN || !okSign) {
          return violation("encoded", `NaN bit pattern mismatch at index ${i}`, P1, {
            actual: gotBits.toString(16),
            expected: `sign=${exp.sign.toString(16)}`,
          });
        }
      } else if (gotBits !== exp.bits) {
        return violation("encoded", `IEEE 754 binary16 mismatch at index ${i}`, P1, {
          actual: `0x${gotBits.toString(16).padStart(4, "0")}`,
          expected: `0x${exp.bits.toString(16).padStart(4, "0")}`,
        });
      }
      const expDecoded = tokenizeFloat(modelDecodeHalfBits(gotBits));
      const gotDecoded = obs.back[i];
      const decDiff = differs("encoded", P1, gotDecoded, expDecoded, `decodeHalf mismatch at ${i}`);
      if (decDiff) {
        return decDiff;
      }
    }
    return pass;
  },
  calibrations: [
    {
      name: "sticky bit dropped in subnormal",
      law: P1,
      history: { constructed: "subnormal sticky bits across all e" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "encoded") {
            return o;
          }
          const v = o.value;
          if (!isEncodedObservation(v)) {
            return o;
          }
          return {
            checkpoint: "encoded",
            value: { ...v, bits: [0, ...v.bits.slice(1)] },
          };
        }),
    },
  ],
});

// =====================================================================
// Property 2: Float32 byte views & Hex conversion
// =====================================================================

type Float32HexHist =
  | { kind: "f32"; values: Array<number>; srcOffsetElems: number; dstOffsetBytes: number }
  | { kind: "hex"; bytes: Array<number>; uppercase: boolean };

const f32HexArb: fc.Arbitrary<Float32HexHist> = fc.oneof(
  fc.record({
    kind: fc.constant("f32" as const),
    values: fc.array(
      fc.oneof(
        fc.constantFrom(
          0,
          -0,
          1.5,
          -2.25,
          2 ** -149,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
          Number.NaN,
        ),
        fc.float({ noDefaultInfinity: false, noNaN: false }),
      ),
      { minLength: 0, maxLength: 10 },
    ),
    srcOffsetElems: fc.integer({ min: 0, max: 3 }),
    dstOffsetBytes: fc.integer({ min: 0, max: 5 }),
  }),
  fc.record({
    kind: fc.constant("hex" as const),
    bytes: fc.array(
      fc.oneof(
        fc.constantFrom(0x00, 0x01, 0x09, 0x0a, 0x0f, 0x10, 0xa0, 0xff),
        fc.integer({ min: 0, max: 255 }),
      ),
      { minLength: 0, maxLength: 32 },
    ),
    uppercase: fc.boolean(),
  }),
);

const p2States = ["unaligned copy", "zero-copy alias", "hex padding and case"] as const;

oracleProperty({
  id: "vectors/float32-and-hex",
  owns: [
    "src/embeddings/vectors.ts#float32Bytes",
    "src/embeddings/vectors.ts#bytesToFloat32",
    "src/embeddings/vectors.ts#toHex",
    "src/embeddings/vectors.ts#fromHex",
  ],
  law: {
    statement:
      "float32Bytes exposes a zero-copy Uint8Array view preserving slice bounds; bytesToFloat32 safely copies unaligned byte slices into an independent Float32Array; toHex and fromHex round-trip byte arrays with padded lowercase output.",
    authority: AUTHORITY,
    limits:
      "bytesToFloat32 requires byteLength % 4 === 0; fromHex assumes valid even-length hex digits.",
  },
  histories: {
    arbitrary: f32HexArb,
    states: [...p2States],
    runs: 80,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "unaligned bytesToFloat32 copy and zero-copy float32Bytes",
        enters: ["unaligned copy", "zero-copy alias"],
        build: (): Float32HexHist => ({
          kind: "f32",
          values: [1.5, -0, Number.POSITIVE_INFINITY, Number.NaN],
          srcOffsetElems: 2,
          dstOffsetBytes: 3,
        }),
      },
      {
        name: "hex zero padding and uppercase inverse",
        enters: ["hex padding and case"],
        build: (): Float32HexHist => ({
          kind: "hex",
          bytes: [0x00, 0x01, 0x0a, 0x0f, 0x10, 0xfe, 0xff],
          uppercase: true,
        }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "f32") {
      if (h.dstOffsetBytes % 4 !== 0 && h.values.length > 0) {
        out.push("unaligned copy");
      }
      if (h.values.length > 0) {
        out.push("zero-copy alias");
      }
    }
    if (
      h.kind === "hex" &&
      h.uppercase &&
      h.bytes.some((b) => b < 16) &&
      h.bytes.some((b) => b >= 16)
    ) {
      out.push("hex padding and case");
    }
    return out;
  },
  model: (h: Float32HexHist) => {
    if (h.kind === "f32") {
      return h.values.map((v) => Math.fround(v));
    }
    return h.bytes;
  },
  driver: (h: Float32HexHist, observe) => {
    try {
      if (h.kind === "hex") {
        const u8 = Uint8Array.from(h.bytes);
        const hex = toHex(u8);
        const decoded = fromHex(h.uppercase ? hex.toUpperCase() : hex);
        observe("hex", {
          hexLen: hex.length,
          isLowerHex: /^[0-9a-f]*$/.test(hex),
          decoded: Array.from(decoded),
        });
        return;
      }

      const totalElems = h.srcOffsetElems + h.values.length + 2;
      const f32Backing = new Float32Array(totalElems);
      f32Backing.fill(99.5);
      const srcView = f32Backing.subarray(h.srcOffsetElems, h.srcOffsetElems + h.values.length);
      for (let i = 0; i < h.values.length; i++) {
        srcView[i] = h.values[i]!;
      }
      const rawView = float32Bytes(srcView);
      const sameBuffer = rawView.buffer === srcView.buffer;
      const byteOffsetMatch = rawView.byteOffset === srcView.byteOffset;
      const byteLengthMatch = rawView.byteLength === srcView.byteLength;

      // Place bytes at an arbitrary unaligned offset surrounded by sentinels
      const unalignedBacking = new Uint8Array(h.dstOffsetBytes + rawView.byteLength + 4);
      unalignedBacking.fill(0xaa);
      unalignedBacking.set(rawView, h.dstOffsetBytes);
      const unalignedSlice = unalignedBacking.subarray(
        h.dstOffsetBytes,
        h.dstOffsetBytes + rawView.byteLength,
      );
      const restored = bytesToFloat32(unalignedSlice);

      // Check aliasing semantics:
      // 1. Mutating srcView[0] MUST be reflected in rawView (zero-copy float32Bytes)
      // 2. Mutating unalignedSlice[0..3] MUST NOT affect restored (copying bytesToFloat32)
      let aliasVisible = true;
      let copyIsolated = true;
      if (h.values.length > 0) {
        const beforeBits = new DataView(restored.buffer).getUint32(0, true);
        srcView[0] = 42.25;
        const mutatedSrcBits = new DataView(
          rawView.buffer,
          rawView.byteOffset,
          rawView.byteLength,
        ).getUint32(0, true);
        const expectedMutatedBits = new DataView(new Float32Array([42.25]).buffer).getUint32(
          0,
          true,
        );
        aliasVisible = mutatedSrcBits === expectedMutatedBits;

        unalignedSlice[0] ^= 0xff;
        unalignedSlice[3] ^= 0xff;
        const afterBits = new DataView(restored.buffer).getUint32(0, true);
        copyIsolated = afterBits === beforeBits;
      }

      observe("f32", {
        sameBuffer,
        byteOffsetMatch,
        byteLengthMatch,
        aliasVisible,
        copyIsolated,
        restored: Array.from(restored, (n) => tokenizeFloat(n)),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P2);
    }
    if (h.kind === "hex") {
      const obs = trace.find((o) => o.checkpoint === "hex")?.value;
      if (!obs) {
        return violation("hex", "missing hex observation", P2);
      }
      const exp = owed;
      return (
        differs("hex", P2, obs, {
          hexLen: exp.length * 2,
          isLowerHex: true,
          decoded: exp,
        }) ?? pass
      );
    }

    const obs = trace.find((o) => o.checkpoint === "f32")?.value;
    if (!obs) {
      return violation("f32", "missing f32 observation", P2);
    }
    const exp = owed.map((n) => tokenizeFloat(n));
    return (
      differs("f32", P2, obs, {
        sameBuffer: true,
        byteOffsetMatch: true,
        byteLengthMatch: true,
        aliasVisible: true,
        copyIsolated: true,
        restored: exp,
      }) ?? pass
    );
  },
  calibrations: [
    {
      name: "bytesToFloat32 drops unaligned offset",
      law: P2,
      history: { constructed: "unaligned bytesToFloat32 copy and zero-copy float32Bytes" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "f32") {
            return o;
          }
          const v = o.value;
          if (typeof v !== "object" || v === null) {
            return o;
          }
          return { checkpoint: "f32", value: { ...v, copyIsolated: false } };
        }),
    },
  ],
});

// =====================================================================
// Property 3: loadTransform & project (src/embeddings/transform.ts)
// =====================================================================

let sharedDbPromise: Promise<Database> | null = null;
async function getFreshDb(): Promise<Database> {
  if (!sharedDbPromise) {
    sharedDbPromise = createTestDb();
  }
  const db = await sharedDbPromise;
  await db.delete(embeddingTransforms);
  return db;
}

type TransformHist =
  | { kind: "missing"; failDb: boolean }
  | { kind: "load"; aByteLen: number; bByteLen: number; failDb: boolean }
  | { kind: "project"; xLen: number; aShort: boolean; bShort: boolean; seed: number };

const EXPECTED_A_BYTES = EMBEDDING_DIMENSIONS * EMBEDDING_INPUT_DIMENSIONS * 4;
const EXPECTED_B_BYTES = EMBEDDING_DIMENSIONS * 4;

const transformHistArb: fc.Arbitrary<TransformHist> = fc.oneof(
  fc.record({
    kind: fc.constant("missing" as const),
    failDb: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("load" as const),
    aByteLen: fc.constantFrom(EXPECTED_A_BYTES, EXPECTED_A_BYTES - 4, 8, 5, 0),
    bByteLen: fc.constantFrom(EXPECTED_B_BYTES, EXPECTED_B_BYTES - 4, 8, 5, 0),
    failDb: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("project" as const),
    xLen: fc.oneof(
      fc.constantFrom(
        EMBEDDING_INPUT_DIMENSIONS,
        EMBEDDING_INPUT_DIMENSIONS + 1,
        EMBEDDING_INPUT_DIMENSIONS - 5,
        12,
        0,
      ),
      fc.integer({ min: 0, max: EMBEDDING_INPUT_DIMENSIONS + 2 }),
    ),
    aShort: fc.boolean(),
    bShort: fc.boolean(),
    seed: fc.integer({ min: 1, max: 10_000 }),
  }),
);

function buildDeterministicTransform(seed: number, aShort: boolean, bShort: boolean) {
  const aLen = aShort ? 10 : EMBEDDING_DIMENSIONS * EMBEDDING_INPUT_DIMENSIONS;
  const bLen = bShort ? 3 : EMBEDDING_DIMENSIONS;
  const a = new Float32Array(aLen);
  const b = new Float32Array(bLen);
  // Populate first, middle, and last rows/cols cleanly
  for (let i = 0; i < bLen; i++) {
    b[i] = ((i + seed) % 11) - 5;
  }
  const cols = EMBEDDING_INPUT_DIMENSIONS;
  if (!aShort) {
    a[cols] = 1.5;
  }
  for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
    const idx1 = i * cols + (i % cols);
    if (idx1 < aLen) {
      a[idx1] = ((i + seed) % 7) - 3;
    }
    const idxLast = i * cols + (cols - 1);
    if (idxLast < aLen) {
      a[idxLast] = 0.25 * ((i % 3) - 1);
    }
  }
  return { a, b };
}

function buildDeterministicX(len: number, seed: number) {
  const x = Float32Array.from({ length: len }, (_, j) => ((j * 3 + seed) % 9) - 4);
  if (len > EMBEDDING_INPUT_DIMENSIONS && x[EMBEDDING_INPUT_DIMENSIONS] === 0) {
    x[EMBEDDING_INPUT_DIMENSIONS] = 1;
  }
  return x;
}

const p3States = [
  "missing row",
  "valid transform",
  "non-multiple-of-4 blob",
  "multiple-of-4 wrong size",
  "db failure",
  "project short vectors",
] as const;

oracleProperty({
  id: "vectors/transform",
  owns: ["src/embeddings/transform.ts#loadTransform", "src/embeddings/transform.ts#project"],
  law: {
    statement:
      "loadTransform returns null when absent, exact Float32Array matrices when sizes match, and EmbeddingTransformError (without throwing) on DB errors or any byte-length mismatch including non-multiple-of-4 BLOBs; project returns Ax + b and ||z||_2.",
    authority: AUTHORITY,
    limits: "Uses linear row-major matrix multiplication in float64 accumulation before norm sqrt.",
  },
  histories: {
    arbitrary: transformHistArb,
    states: [...p3States],
    runs: 60,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "missing transform",
        enters: ["missing row"],
        build: (): TransformHist => ({ kind: "missing", failDb: false }),
      },
      {
        name: "valid transform roundtrip",
        enters: ["valid transform"],
        build: (): TransformHist => ({
          kind: "load",
          aByteLen: EXPECTED_A_BYTES,
          bByteLen: EXPECTED_B_BYTES,
          failDb: false,
        }),
      },
      {
        name: "corrupt 5-byte blob in a returns error value",
        enters: ["non-multiple-of-4 blob"],
        build: (): TransformHist => ({
          kind: "load",
          aByteLen: 5,
          bByteLen: EXPECTED_B_BYTES,
          failDb: false,
        }),
      },
      {
        name: "corrupt 5-byte blob in b returns error value",
        enters: ["non-multiple-of-4 blob"],
        build: (): TransformHist => ({
          kind: "load",
          aByteLen: EXPECTED_A_BYTES,
          bByteLen: 5,
          failDb: false,
        }),
      },
      {
        name: "wrong multiple-of-4 size returns error value",
        enters: ["multiple-of-4 wrong size"],
        build: (): TransformHist => ({
          kind: "load",
          aByteLen: 8,
          bByteLen: EXPECTED_B_BYTES,
          failDb: false,
        }),
      },
      {
        name: "db query failure returns error value",
        enters: ["db failure"],
        build: (): TransformHist => ({
          kind: "load",
          aByteLen: EXPECTED_A_BYTES,
          bByteLen: EXPECTED_B_BYTES,
          failDb: true,
        }),
      },
      {
        name: "project with short x and short transform arrays",
        enters: ["project short vectors"],
        build: (): TransformHist => ({
          kind: "project",
          xLen: 12,
          aShort: true,
          bShort: true,
          seed: 7,
        }),
      },
      {
        name: "project with full dimensions",
        enters: [],
        build: (): TransformHist => ({
          kind: "project",
          xLen: EMBEDDING_INPUT_DIMENSIONS + 1,
          aShort: false,
          bShort: false,
          seed: 42,
        }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "missing" && !h.failDb) {
      out.push("missing row");
    }
    if (h.kind === "load") {
      if (h.failDb) {
        out.push("db failure");
      } else if (h.aByteLen === EXPECTED_A_BYTES && h.bByteLen === EXPECTED_B_BYTES) {
        out.push("valid transform");
      } else if (h.aByteLen % 4 !== 0 || h.bByteLen % 4 !== 0) {
        out.push("non-multiple-of-4 blob");
      } else {
        out.push("multiple-of-4 wrong size");
      }
    }
    if (h.kind === "project" && (h.aShort || h.bShort || h.xLen < EMBEDDING_INPUT_DIMENSIONS)) {
      out.push("project short vectors");
    }
    return out;
  },
  model: (h: TransformHist) => {
    if (h.kind === "missing") {
      return h.failDb ? { kind: "error", reason: "db" } : { kind: "null" };
    }
    if (h.kind === "load") {
      if (h.failDb) {
        return { kind: "error", reason: "db" };
      }
      if (h.aByteLen === EXPECTED_A_BYTES && h.bByteLen === EXPECTED_B_BYTES) {
        return { kind: "ok" };
      }
      return { kind: "error", reason: "size" };
    }
    const { a, b } = buildDeterministicTransform(h.seed, h.aShort, h.bShort);
    const x = buildDeterministicX(h.xLen, h.seed);
    const z = Array.from<number>({ length: EMBEDDING_DIMENSIONS });
    let sq = 0;
    for (let i = 0; i < EMBEDDING_DIMENSIONS; i++) {
      let acc = b[i] ?? 0;
      for (let j = 0; j < EMBEDDING_INPUT_DIMENSIONS; j++) {
        acc += (a[i * EMBEDDING_INPUT_DIMENSIONS + j] ?? 0) * (x[j] ?? 0);
      }
      z[i] = acc;
      sq += acc * acc;
    }
    return { z, norm: Math.sqrt(sq) };
  },
  driver: async (h: TransformHist, observe) => {
    try {
      const { loadTransform } = await import("../../src/embeddings/transform.ts");
      if (h.kind === "project") {
        const { a, b } = buildDeterministicTransform(h.seed, h.aShort, h.bShort);
        const x = buildDeterministicX(h.xLen, h.seed);
        const res = project({ model: "m-proj", a, b }, x);
        observe("project", res);
        return;
      }

      const db = await getFreshDb();
      await db.insert(embeddingTransforms).values({
        model: "other-model",
        a: new Uint8Array(4),
        b: new Uint8Array(4),
      });
      let expectedA: Float32Array | null = null;
      let expectedB: Float32Array | null = null;
      if (h.kind === "load") {
        let aBlob: Uint8Array;
        let bBlob: Uint8Array;
        if (h.aByteLen === EXPECTED_A_BYTES && h.bByteLen === EXPECTED_B_BYTES) {
          const { a, b } = buildDeterministicTransform(13, false, false);
          expectedA = a;
          expectedB = b;
          aBlob = float32Bytes(a);
          bBlob = float32Bytes(b);
        } else {
          aBlob = new Uint8Array(h.aByteLen).fill(1);
          bBlob = new Uint8Array(h.bByteLen).fill(2);
        }
        await db.insert(embeddingTransforms).values({ model: "m1", a: aBlob, b: bBlob });
      }

      const client = db.$client;
      const origExecute = client.execute.bind(client);
      if (h.failDb) {
        const fakeErr = new Error("injected db boom");
        client.execute = async () => {
          throw fakeErr;
        };
      }
      try {
        const res = await loadTransform({ db, model: "m1" });
        if (res === null) {
          observe("load", { kind: "null" });
        } else if (res instanceof Error) {
          const causeErr = res.cause instanceof Error ? res.cause : null;
          const rootCause =
            causeErr && "cause" in causeErr ? (causeErr as { cause?: unknown }).cause : null;
          observe("load", {
            kind: "error",
            name: res.name,
            hasModel: res.message.includes("m1"),
            hasLibsqlFail: causeErr !== null,
            causeMsg: causeErr?.message ?? String(res.cause),
            hasWhereInQuery:
              causeErr?.message.includes('where "embedding_transforms"."model" = ?') ?? false,
            preservedRootCause: rootCause !== null,
          });
        } else {
          observe("load", {
            kind: "ok",
            model: res.model,
            aMatches:
              expectedA !== null &&
              res.a.length === expectedA.length &&
              res.a[0] === expectedA[0] &&
              res.a.at(-1) === expectedA.at(-1),
            bMatches:
              expectedB !== null &&
              res.b.length === expectedB.length &&
              res.b[0] === expectedB[0] &&
              res.b.at(-1) === expectedB.at(-1),
          });
        }
      } finally {
        if (h.failDb) {
          client.execute = origExecute;
        }
      }
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const t = trace.find((o) => o.checkpoint === "threw");
    if (t) {
      return violation("threw", `uncaught exception: ${String(t.value)}`, P3);
    }
    if (h.kind === "project") {
      const obs = trace.find((o) => o.checkpoint === "project")?.value;
      return differs("project", P3, obs, owed) ?? pass;
    }
    const obs = trace.find((o) => o.checkpoint === "load")?.value;
    if (!obs) {
      return violation("load", "missing load observation", P3);
    }
    if (!("kind" in owed)) {
      return violation("load", "model owed a projection for a load history", P3);
    }
    const exp = owed;
    const expReason = "reason" in exp ? exp.reason : undefined;
    const obsCauseMsg = typeof obs === "object" && "causeMsg" in obs ? obs.causeMsg : undefined;
    if (exp.kind === "null") {
      return differs("load", P3, obs, { kind: "null" }) ?? pass;
    }
    if (exp.kind === "ok") {
      return (
        differs("load", P3, obs, { kind: "ok", model: "m1", aMatches: true, bMatches: true }) ??
        pass
      );
    }
    return (
      differs("load", P3, obs, {
        kind: "error",
        name: "EmbeddingTransformError",
        hasModel: true,
        hasLibsqlFail: true,
        causeMsg: expReason === "size" ? "変換の大きさが次元数と合わない" : String(obsCauseMsg),
        hasWhereInQuery: expReason === "db",
        preservedRootCause: expReason === "db",
      }) ?? pass
    );
  },
  calibrations: [
    {
      name: "loadTransform throws RangeError instead of returning Error",
      law: P3,
      history: { constructed: "corrupt 5-byte blob in a returns error value" },
      corrupt: () => [
        {
          checkpoint: "threw",
          value: "RangeError: byte length of Float32Array should be a multiple of 4",
        },
      ],
    },
  ],
});
