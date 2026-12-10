/**
 * This oracle owns dense matrix algebra (`src/embeddings/linear-algebra.ts`),
 * streaming statistics and geometry (`src/embeddings/statistics.ts`), and
 * metric query projection (`src/embeddings/metric.ts#toQuery`).
 *
 * ```ts
 * cholesky(A, n)          // -> lower L with L L^T = A and diag > 0, or null if non-SPD
 * invertLower(L, n)       // -> lower W with W L = I
 * lowerGram(W, n)         // -> symmetric W^T W = A^-1
 * toGeometry(moments)     // -> { mean, precision, whitener } | null (n <= k or singular)
 * toQuery(z, metric)      // -> { u: P(z - m), uNorm, meanDotU, isotropicScale }
 * ```
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { EMBEDDING_DIMENSIONS } from "db/constants";
import fc from "fast-check";
import { createGaussian } from "../helpers/random.ts";

const AUTHORITY =
  "apps/api/src/embeddings/linear-algebra.ts; apps/api/src/embeddings/statistics.ts; " +
  "apps/api/src/embeddings/metric.ts; apps/api/tests/embeddings/statistics.test.ts; " +
  "docs/adr/0019-embedding-search-in-raw-sql.md.";

const SEEDS = [20_261_208];
const L_LA = "E1 Cholesky, lower triangular inversion, and Gram precision reconstruction";
const L_STATS = "E2 streaming moments, whitening geometry, drift, and toQuery identities";

// =====================================================================
// Independent Float64 reference helpers
// =====================================================================

function matMul(a: ArrayLike<number>, b: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let p = 0; p < n; p++) {
        s += (a[i * n + p] ?? 0) * (b[p * n + j] ?? 0);
      }
      out[i * n + j] = s;
    }
  }
  return out;
}

function matTranspose(a: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      out[i * n + j] = a[j * n + i] ?? 0;
    }
  }
  return out;
}

function maxDiffMatrix(a: ArrayLike<number>, b: ArrayLike<number>, n: number): number {
  let worst = 0;
  for (let i = 0; i < n * n; i++) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (Number.isNaN(d)) {
      return Number.POSITIVE_INFINITY;
    }
    if (d > worst) {
      worst = d;
    }
  }
  return worst;
}

function maxDiffIdentity(a: ArrayLike<number>, n: number): number {
  let worst = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const d = Math.abs((a[i * n + j] ?? 0) - (i === j ? 1 : 0));
      if (Number.isNaN(d)) {
        return Number.POSITIVE_INFINITY;
      }
      if (d > worst) {
        worst = d;
      }
    }
  }
  return worst;
}

// =====================================================================
// Property 1: Linear Algebra (cholesky, invertLower, lowerGram)
// =====================================================================

type LaKind = "spd" | "zeroDiag" | "negDiag" | "rankDeficient" | "indefinite" | "nanEntry";
type LaHist = { n: number; kind: LaKind; seed: number };

const laArb: fc.Arbitrary<LaHist> = fc.record({
  n: fc.integer({ min: 0, max: 6 }),
  kind: fc.constantFrom<LaKind>(
    "spd",
    "zeroDiag",
    "negDiag",
    "rankDeficient",
    "indefinite",
    "nanEntry",
  ),
  seed: fc.integer({ min: 1, max: 100_000 }),
});

const LA_STATES = ["n-zero", "spd", "non-spd"] as const;

function buildTestMatrix(h: LaHist): Float64Array {
  const { n, kind, seed } = h;
  const g = createGaussian(seed);
  if (n === 0) {
    return new Float64Array(0);
  }

  if (kind === "spd") {
    const m = Array.from({ length: n * n }, () => g() * 0.5);
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = i === j ? 0.25 : 0;
        for (let p = 0; p < n; p++) {
          s += m[i * n + p] * m[j * n + p];
        }
        a[i * n + j] = s;
        a[j * n + i] = s;
      }
    }
    return a;
  }

  if (kind === "zeroDiag") {
    const a = new Float64Array(n * n);
    for (let i = 0; i < n - 1; i++) {
      a[i * n + i] = 1;
    }
    return a;
  }

  if (kind === "negDiag") {
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      a[i * n + i] = 1;
    }
    a[(n - 1) * n + (n - 1)] = -0.1;
    return a;
  }

  if (kind === "nanEntry") {
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      a[i * n + i] = 1;
    }
    a[(n - 1) * n + (n - 1)] = Number.NaN;
    return a;
  }

  if (kind === "rankDeficient" && n >= 2) {
    const v = Array.from({ length: n }, () => Math.trunc(g() * 4) || 1);
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        a[i * n + j] = v[i] * v[j];
      }
    }
    return a;
  }

  if (kind === "indefinite" && n >= 2) {
    const a = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
      a[i * n + i] = 1;
    }
    a[0 * n + 1] = 2;
    a[1 * n + 0] = 2;
    return a;
  }

  // Fallback for n === 1 on rankDeficient / indefinite: force negative entry so non-SPD holds
  return Float64Array.from([-1]);
}

oracleProperty({
  id: "embeddings-math/linear-algebra",
  owns: [
    "src/embeddings/linear-algebra.ts#cholesky",
    "src/embeddings/linear-algebra.ts#invertLower",
    "src/embeddings/linear-algebra.ts#lowerGram",
  ],
  work: { ratio: 1.01 },
  law: {
    statement:
      "cholesky decomposes any n x n SPD matrix A into lower triangular L with positive diagonal and L L^T = A (and returns null for any non-SPD matrix), invertLower computes lower W = L^-1 with W L = I, and lowerGram computes symmetric W^T W = A^-1.",
    authority: AUTHORITY,
    limits: "Evaluated for matrix dimensions n in [0, 6] under IEEE-754 float64 tolerances.",
  },
  histories: {
    arbitrary: laArb,
    states: [...LA_STATES],
    runs: 40,
    fixedSeeds: SEEDS,
    constructed: [
      { name: "zero dimension", enters: ["n-zero"], build: () => ({ n: 0, kind: "spd", seed: 1 }) },
      {
        name: "4x4 SPD factorize invert gram",
        enters: ["spd"],
        build: () => ({ n: 4, kind: "spd", seed: 7 }),
      },
      {
        name: "3x3 zero diagonal rejected",
        enters: ["non-spd"],
        build: () => ({ n: 3, kind: "zeroDiag", seed: 2 }),
      },
      {
        name: "2x2 indefinite rejected",
        enters: ["non-spd"],
        build: () => ({ n: 2, kind: "indefinite", seed: 3 }),
      },
      {
        name: "4x4 rank-1 rejected",
        enters: ["non-spd"],
        build: () => ({ n: 4, kind: "rankDeficient", seed: 4 }),
      },
      {
        name: "2x2 NaN entry rejected",
        enters: ["non-spd"],
        build: () => ({ n: 2, kind: "nanEntry", seed: 5 }),
      },
    ],
  },
  reached: (h) => {
    if (h.n === 0) {
      return ["n-zero"];
    }
    if (h.kind === "spd") {
      return ["spd"];
    }
    return ["non-spd"];
  },
  model: (h: LaHist) => {
    if (h.n === 0) {
      return { mode: "empty" };
    }
    if (h.kind === "spd") {
      return {
        mode: "spd",
        nonNull: true,
        lowerL: true,
        posDiag: true,
        cholExact: true,
        lowerW: true,
        wlIdentity: true,
        lwIdentity: true,
        symP: true,
        gramMatchesWtW: true,
        paIdentity: true,
      };
    }
    return { mode: "non-spd", isNull: true };
  },
  driver: async (h: LaHist, observe) => {
    try {
      const { cholesky, invertLower, lowerGram } =
        await import("../../src/embeddings/linear-algebra.ts");
      const a = buildTestMatrix(h);
      const l = cholesky(a, h.n);

      if (h.n === 0) {
        const inv = l ? invertLower(l, 0) : null;
        const gram = inv ? lowerGram(inv, 0) : null;
        observe("la", {
          mode: l?.length === 0 && inv?.length === 0 && gram?.length === 0 ? "empty" : "bad-empty",
        });
        return;
      }

      if (h.kind !== "spd") {
        observe("la", { mode: "non-spd", isNull: l === null });
        return;
      }

      if (!l) {
        observe("la", { mode: "spd", nonNull: false });
        return;
      }

      let lowerL = true;
      let posDiag = true;
      for (let i = 0; i < h.n; i++) {
        if (!((l[i * h.n + i] ?? 0) > 0)) {
          posDiag = false;
        }
        for (let j = i + 1; j < h.n; j++) {
          if (l[i * h.n + j] !== 0) {
            lowerL = false;
          }
        }
      }

      const llt = matMul(l, matTranspose(l, h.n), h.n);
      const cholExact = maxDiffMatrix(llt, a, h.n) < 1e-9;

      const w = invertLower(l, h.n);
      let lowerW = true;
      for (let i = 0; i < h.n; i++) {
        for (let j = i + 1; j < h.n; j++) {
          if (w[i * h.n + j] !== 0) {
            lowerW = false;
          }
        }
      }
      const wlIdentity = maxDiffIdentity(matMul(w, l, h.n), h.n) < 1e-9;
      const lwIdentity = maxDiffIdentity(matMul(l, w, h.n), h.n) < 1e-9;

      const p = lowerGram(w, h.n);
      let symP = true;
      for (let i = 0; i < h.n; i++) {
        for (let j = 0; j < i; j++) {
          if (Math.abs((p[i * h.n + j] ?? 0) - (p[j * h.n + i] ?? 0)) > 1e-12) {
            symP = false;
          }
        }
      }
      const wtw = matMul(matTranspose(w, h.n), w, h.n);
      const gramMatchesWtW = maxDiffMatrix(p, wtw, h.n) < 1e-11;
      const paIdentity = maxDiffIdentity(matMul(p, a, h.n), h.n) < 1e-8;

      observe("la", {
        mode: "spd",
        nonNull: true,
        lowerL,
        posDiag,
        cholExact,
        lowerW,
        wlIdentity,
        lwIdentity,
        symP,
        gramMatchesWtW,
        paIdentity,
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_LA);
    }
    const obs = trace.find((o) => o.checkpoint === "la")?.value;
    if (!obs) {
      return violation("la", "missing la observation", L_LA);
    }
    return differs("la", L_LA, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "indefinite 2x2 matrix mistakenly accepted as SPD",
      law: L_LA,
      history: { constructed: "2x2 indefinite rejected" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "la"
            ? { checkpoint: "la", value: { mode: "non-spd", isNull: false } }
            : o,
        ),
    },
  ],
});

function sampleRowDiffIdentity(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  n: number,
  rows: ReadonlyArray<number>,
): number {
  let worst = 0;
  for (const i of rows) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let p = 0; p < n; p++) {
        s += (a[i * n + p] ?? 0) * (b[p * n + j] ?? 0);
      }
      const d = Math.abs(s - (i === j ? 1 : 0));
      if (Number.isNaN(d)) {
        return Number.POSITIVE_INFINITY;
      }
      if (d > worst) {
        worst = d;
      }
    }
  }
  return worst;
}

interface SyntheticGeometry {
  mean: Float64Array;
  precision: Float64Array;
  whitener: Float64Array;
}

function makeSyntheticGeometry(k: number): SyntheticGeometry {
  const mean = Float64Array.from({ length: k }, (_, i) => 0.2 + (i % 7) * 0.07);
  const precision = new Float64Array(k * k);
  const whitener = new Float64Array(k * k);
  // Diagonal + (0,1) off-diagonal coupling so non-diagonal P terms are non-zero
  precision[0] = 2;
  precision[1] = 0.5;
  precision[k] = 0.5;
  precision[k + 1] = 2;
  const l00 = Math.sqrt(2);
  const l10 = 0.5 / l00;
  const l11 = Math.sqrt(2 - l10 * l10);
  // W = L^T gives W^T W = P
  whitener[0] = l00;
  whitener[1] = l10;
  whitener[k + 1] = l11;
  for (let i = 2; i < k; i++) {
    const d = 1 + (i % 5) * 0.25;
    precision[i * k + i] = d;
    whitener[i * k + i] = Math.sqrt(d);
  }
  return { mean, precision, whitener };
}

// =====================================================================
// Property 2: Statistics Geometry & Metric Query Projection
// =====================================================================

const K = EMBEDDING_DIMENSIONS;
const N_DATA = K + 1;
const gaussStats = createGaussian(17);
const DATA_FULL: ReadonlyArray<Array<number>> = Array.from({ length: N_DATA }, () =>
  Array.from({ length: K }, (_, i) => 0.25 + (i % 7) * 0.05 + gaussStats() * (0.4 + i / K)),
);

const REF_MEAN = Float64Array.from(
  { length: K },
  (_, i) => DATA_FULL.reduce((sum, row) => sum + row[i], 0) / N_DATA,
);
const REF_COV = (() => {
  const c = new Float64Array(K * K);
  for (const row of DATA_FULL) {
    for (let i = 0; i < K; i++) {
      const di = row[i] - REF_MEAN[i];
      for (let j = i; j < K; j++) {
        c[i * K + j] += (di * (row[j] - REF_MEAN[j])) / N_DATA;
      }
    }
  }
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < i; j++) {
      c[i * K + j] = c[j * K + i]!;
    }
  }
  return c;
})();

const EXTRA_VEC = Array.from({ length: K }, () => gaussStats());
const SYNTH_GEOM = makeSyntheticGeometry(K);
const SAMPLE_ROWS = [0, 1, 7, 31, 63, 127, 254, 255];
const PACKED_256 = (() => {
  const m = new Float64Array(((K + 1) * (K + 2)) / 2);
  m[m.length - 1] = K;
  return m;
})();

type StatsCaseId =
  | "momentsAddRemoveAndInsufficient"
  | "toGeometryPrecisionAndRestore"
  | "driftNullAndCurrent"
  | "toQueryIdentities";

const STATS_CASES: ReadonlyArray<StatsCaseId> = [
  "momentsAddRemoveAndInsufficient",
  "toGeometryPrecisionAndRestore",
  "driftNullAndCurrent",
  "toQueryIdentities",
];

oracleProperty({
  id: "embeddings-math/statistics-and-metric",
  owns: ["src/embeddings/statistics.ts", "src/embeddings/metric.ts#toQuery"],
  work: { ratio: 1.0 },
  law: {
    statement:
      "accumulate(+1/-1) is reversible and tracks sample count; toGeometry requires n > K full-rank data and produces P = Cov^-1 and W with W^T W = P; geometryFromPrecision rejects non-SPD precision and preserves precisionNorm; drift compares against identity when current is null; toQuery satisfies u = P(z-m), uNorm = ||u||, meanDotU = <m,u>, and isotropicScale = sqrt(tr(P)/K).",
    authority: AUTHORITY,
    limits: "Enumerates mathematical identities across a full-rank 256-dim Gaussian cloud.",
  },
  histories: {
    enumerated: STATS_CASES.map((id) => ({ id })),
    states: [...STATS_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (h: { id: StatsCaseId }, observe) => {
    try {
      const [
        {
          accumulate,
          drift,
          emptyMoments,
          geometryFromPrecision,
          momentsCount,
          precisionNorm,
          toGeometry,
        },
        { toQuery },
      ] = await Promise.all([
        import("../../src/embeddings/statistics.ts"),
        import("../../src/embeddings/metric.ts"),
      ]);

      if (h.id === "momentsAddRemoveAndInsufficient") {
        const m0 = emptyMoments();
        const emptyOk =
          m0.length === ((K + 1) * (K + 2)) / 2 &&
          momentsCount(m0) === 0 &&
          toGeometry(m0) === null;

        const mRank1 = emptyMoments();
        for (let i = 0; i < N_DATA; i++) {
          accumulate(mRank1, DATA_FULL[0], 1);
        }
        const rankDefNull = momentsCount(mRank1) === N_DATA && toGeometry(mRank1) === null;

        const base = emptyMoments();
        const mut = emptyMoments();
        for (const z of DATA_FULL.slice(0, 12)) {
          accumulate(base, z, 1);
          accumulate(mut, z, 1);
        }
        accumulate(mut, EXTRA_VEC, 1);
        const addedCountOk = momentsCount(mut) === 13;
        accumulate(mut, EXTRA_VEC, -1);
        const restoredCountOk = momentsCount(mut) === 12;
        let maxRestoreDiff = 0;
        for (let i = 0; i < base.length; i++) {
          maxRestoreDiff = Math.max(maxRestoreDiff, Math.abs(mut[i] - base[i]));
        }

        const guarded = new Float64Array(base.length + 5);
        accumulate(guarded, EXTRA_VEC, 1);
        let noOutOfBounds = true;
        for (let i = base.length; i < guarded.length; i++) {
          if (guarded[i] !== 0) {
            noOutOfBounds = false;
          }
        }
        observe("stats", {
          ok:
            emptyOk &&
            rankDefNull &&
            addedCountOk &&
            restoredCountOk &&
            maxRestoreDiff < 1e-9 &&
            noOutOfBounds,
        });
        return;
      }

      if (h.id === "toGeometryPrecisionAndRestore") {
        const moments = emptyMoments();
        for (const z of DATA_FULL.slice(0, K)) {
          accumulate(moments, z, 1);
        }
        const boundaryNull = momentsCount(moments) === K && toGeometry(moments) === null;
        accumulate(moments, DATA_FULL[K], 1);
        const geom = toGeometry(moments);
        if (!geom) {
          observe("stats", { ok: false, reason: "unexpected null geometry" });
          return;
        }
        let maxMeanDiff = 0;
        for (let i = 0; i < K; i++) {
          maxMeanDiff = Math.max(maxMeanDiff, Math.abs(geom.mean[i] - REF_MEAN[i]));
        }
        const pcErr = sampleRowDiffIdentity(geom.precision, REF_COV, K, SAMPLE_ROWS);
        let wtwWorst = 0;
        for (const i of SAMPLE_ROWS) {
          for (let j = 0; j < K; j++) {
            let s = 0;
            for (let p = 0; p < K; p++) {
              s += (geom.whitener[p * K + i] ?? 0) * (geom.whitener[p * K + j] ?? 0);
            }
            wtwWorst = Math.max(wtwWorst, Math.abs(s - (geom.precision[i * K + j] ?? 0)));
          }
        }

        // Independent Float64 (z - m)^T P (z - m)
        const d = Float64Array.from({ length: K }, (_, i) => EXTRA_VEC[i] - geom.mean[i]);
        let quad = 0;
        for (let i = 0; i < K; i++) {
          let acc = 0;
          for (let j = 0; j < K; j++) {
            acc += geom.precision[i * K + j] * d[j];
          }
          quad += d[i] * acc;
        }
        const pnormDiff = Math.abs(precisionNorm(EXTRA_VEC, geom) - Math.sqrt(quad));
        const meanNormZero = precisionNorm(geom.mean, geom) === 0;

        const badZeroP = new Float64Array(K * K);
        const restored = geometryFromPrecision(geom.mean, geom.precision);
        const restoreDiff =
          restored !== null
            ? Math.abs(precisionNorm(EXTRA_VEC, restored) - precisionNorm(EXTRA_VEC, geom))
            : 999;

        observe("stats", {
          ok:
            boundaryNull &&
            maxMeanDiff < 1e-9 &&
            pcErr < 1e-6 &&
            wtwWorst < 1e-6 &&
            pnormDiff < 1e-9 &&
            meanNormZero &&
            geometryFromPrecision(geom.mean, badZeroP) === null &&
            restoreDiff < 1e-9,
        });
        return;
      }

      if (h.id === "driftNullAndCurrent") {
        const geom = SYNTH_GEOM;
        const dNull = drift(null, geom);
        let expDiffSq = 0;
        let expMeanShiftSq = 0;
        for (let i = 0; i < K; i++) {
          let pDotM = 0;
          for (let j = 0; j < K; j++) {
            const pij = geom.precision[i * K + j];
            const old = i === j ? 1 : 0;
            expDiffSq += (pij - old) ** 2;
            pDotM += pij * geom.mean[j];
          }
          expMeanShiftSq += geom.mean[i] * pDotM;
        }
        const nullOk =
          Math.abs(dNull.precisionChange - Math.sqrt(expDiffSq / K)) < 1e-9 &&
          Math.abs(dNull.meanShift - Math.sqrt(expMeanShiftSq)) < 1e-9;

        const dSelf = drift({ mean: geom.mean, precision: geom.precision }, geom);
        const selfOk = dSelf.precisionChange === 0 && dSelf.meanShift === 0;

        const oldMean = Float64Array.from(geom.mean, (v, i) => v + (i === 0 ? 0.5 : 0));
        const oldPrecision = Float64Array.from(geom.precision, (v) => v * 0.5);
        const dMoved = drift({ mean: oldMean, precision: oldPrecision }, geom);
        let pNormSq = 0;
        let diffP = 0;
        for (let i = 0; i < K * K; i++) {
          pNormSq += oldPrecision[i] ** 2;
          diffP += (geom.precision[i] - oldPrecision[i]) ** 2;
        }
        const expMovedChange = Math.sqrt(diffP / pNormSq);
        const expMovedShift = Math.sqrt(0.25 * geom.precision[0]);
        const movedOk =
          Math.abs(dMoved.precisionChange - expMovedChange) < 1e-9 &&
          Math.abs(dMoved.meanShift - expMovedShift) < 1e-9;

        observe("stats", { ok: nullOk && selfOk && movedOk });
        return;
      }

      // toQueryIdentities
      const metric = {
        version: 1,
        mean: Float32Array.from(SYNTH_GEOM.mean),
        precision: Float32Array.from(SYNTH_GEOM.precision),
        pnormColumn: "pnormA" as const,
      };
      const q = toQuery(EXTRA_VEC, metric);
      const qMean = toQuery(metric.mean, metric);

      const expU = Array.from({ length: K }, (_, i) => {
        let s = 0;
        for (let j = 0; j < K; j++) {
          s += metric.precision[i * K + j] * (EXTRA_VEC[j] - metric.mean[j]);
        }
        return s;
      });
      const expUNorm = Math.hypot(...expU);
      const expMeanDotU = metric.mean.reduce((acc, m, i) => acc + m * expU[i], 0);
      let traceP = 0;
      for (let i = 0; i < K; i++) {
        traceP += metric.precision[i * K + i];
      }
      const expScale = Math.sqrt(traceP / K);

      const maxUDiff = Math.max(...expU.map((v, i) => Math.abs(v - q.u[i])));
      const qOk =
        q.u.length === K &&
        maxUDiff < 1e-9 &&
        Math.abs(q.uNorm - expUNorm) < 1e-9 &&
        Math.abs(q.meanDotU - expMeanDotU) < 1e-9 &&
        Math.abs(q.isotropicScale - expScale) < 1e-9 &&
        qMean.uNorm === 0 &&
        qMean.meanDotU === 0 &&
        qMean.u.every((v) => v === 0) &&
        qMean.isotropicScale === q.isotropicScale;

      observe("stats", { ok: qOk });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_STATS);
    }
    const obs = trace.find((o) => o.checkpoint === "stats")?.value;
    if (!obs) {
      return violation("stats", "missing stats observation", L_STATS);
    }
    return differs("stats", L_STATS, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "toQuery fails to center at mean so uNorm is non-zero",
      law: L_STATS,
      history: { enumerated: "toQueryIdentities" },
      corrupt: () => [{ checkpoint: "stats", value: { ok: false } }],
    },
  ],
});

oracleProperty({
  id: "embeddings-math/geometry-shortcircuit",
  owns: ["src/embeddings/statistics.ts#toGeometry"],
  work: { ratio: 2 },
  law: {
    statement:
      "toGeometry returns null in O(1) without covariance/Cholesky work when n <= EMBEDDING_DIMENSIONS.",
    authority: AUTHORITY,
    limits: "Checks n = K (256) boundary short-circuit.",
  },
  histories: {
    enumerated: [{ id: "boundary256" }],
    states: ["boundary256"],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ isNull: true }),
  driver: async (_h, observe) => {
    try {
      const { toGeometry } = await import("../../src/embeddings/statistics.ts");
      observe("shortcircuit", { isNull: toGeometry(PACKED_256) === null });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_STATS);
    }
    const obs = trace.find((o) => o.checkpoint === "shortcircuit")?.value;
    if (!obs) {
      return violation("shortcircuit", "missing shortcircuit observation", L_STATS);
    }
    return differs("shortcircuit", L_STATS, obs, owed) ?? pass;
  },
});
