/**
 * This oracle owns custom SQLite/libSQL column codecs and value conversions in `packages/db`,
 * checked against IEEE 754 binary16 decoding, Drizzle direct & relational hex() query paths,
 * BLOB round-trips, and timestamp default/onUpdate semantics.
 * It owns `src/schema/columns.ts`.
 *
 * ```ts
 * halfToNumber(h)                   // → exact IEEE 754 binary16 number for every uint16 (0x0000..0xffff)
 * float16Vector({ dimensions })     // → F16_BLOB(n) via vector16() on write; Array<number> of length floor(byteLength / 2) on read (strips trailing 1-byte tag)
 * bytes()                           // → blob column round-tripping Uint8Array with byteOffset preserved
 * timestamp / createdAt / updatedAt // → INTEGER epoch ms as Date; createdAt defaults on insert, updatedAt updates on modification
 * ```
 *
 * The laws:
 * - P4a (`halfToNumber`): For every 16-bit integer `0..0xffff`, `halfToNumber(h)` equals
 *   the IEEE 754 binary16 value (preserving `-0`, subnormals, normals, `±Infinity`, and `NaN`).
 * - P4b (Drizzle column codecs): `float16Vector` produces DDL type `F16_BLOB(n)`, strips
 *   libSQL's trailing 1-byte type tag (including offset subarrays), and reproduces exact
 *   half-precision vectors through both direct `SELECT` and relational `with` (`hex()` JSON)
 *   queries; `bytes` stores and restores binary BLOBs without aliasing loss; `timestamp`,
 *   `createdAt`, and `updatedAt` persist integer epoch ms and update `updatedAt` on row update
 *   without altering `createdAt`.
 */
import { createClient } from "@libsql/client";
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { EMBEDDING_DIMENSIONS as EmbDimsType } from "../../src/constants.ts";
import type { relations as RelationsType } from "../../src/index.ts";

const EMBEDDING_DIMENSIONS: typeof EmbDimsType = 256;

const AUTHORITY =
  "packages/db/src/schema/columns.ts; packages/db/tests/schema.test.ts; " +
  "docs/adr/0002-vector-column-blob-codec.md; IEEE 754 binary16.";

const P4A = "P4a halfToNumber exact binary16";
const P4B = "P4b drizzle column codecs";

const HALF_FINITE: Array<number> = Array.from({ length: 0x7c_00 }, (_, h) => {
  const exp = Math.floor(h / 1024);
  const frac = h % 1024;
  return exp === 0 ? frac * 2 ** -24 : (1024 + frac) * 2 ** (exp - 25);
});

function modelHalfToNumber(h: number): number {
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

type FloatToken = "nan" | "inf" | "-inf" | "-0" | number;
function isFloatToken(value: unknown): value is FloatToken {
  return (
    typeof value === "number" ||
    value === "nan" ||
    value === "inf" ||
    value === "-inf" ||
    value === "-0"
  );
}

function isFloatTokenArray(value: unknown): value is Array<FloatToken> {
  return Array.isArray(value) && value.every(isFloatToken);
}

function hasDirectVec(value: unknown): value is { directVec: Array<number> } {
  return (
    typeof value === "object" &&
    value !== null &&
    "directVec" in value &&
    Array.isArray(value.directVec) &&
    value.directVec.every((n) => typeof n === "number")
  );
}

function tokenize(n: number): FloatToken {
  if (Number.isNaN(n)) {
    return "nan";
  }
  if (n === Number.POSITIVE_INFINITY) {
    return "inf";
  }
  if (n === Number.NEGATIVE_INFINITY) {
    return "-inf";
  }
  if (Object.is(n, -0)) {
    return "-0";
  }
  return n;
}

// =====================================================================
// Property 1: halfToNumber (src/schema/columns.ts)
// =====================================================================

type HalfNumHist =
  | { name: string; kind: "sweep" }
  | { name: string; kind: "sample"; codes: Array<number> };

const halfNumHistories: ReadonlyArray<HalfNumHist> = [
  { name: "exhaustive 65536 bit patterns", kind: "sweep" },
  {
    name: "signed zero subnormal infinity and NaN",
    kind: "sample",
    codes: [
      0x00_00, 0x80_00, 0x00_01, 0x80_01, 0x03_ff, 0x83_ff, 0x04_00, 0x84_00, 0x3c_00, 0xbc_00,
      0x7b_ff, 0xfb_ff, 0x7c_00, 0xfc_00, 0x7c_01, 0x7e_00, 0xff_ff,
    ],
  },
  {
    name: "normal fractions and negative subnormals",
    kind: "sample",
    codes: [0x35_55, 0xb5_55, 0x38_00, 0xb8_00, 0x40_00, 0xc0_00, 0x01_00, 0x81_00],
  },
];

oracleProperty({
  id: "columns/half-to-number",
  owns: ["src/schema/columns.ts#halfToNumber"],
  law: {
    statement:
      "For every 16-bit unsigned integer 0x0000..0xffff, halfToNumber returns the exact IEEE 754 binary16 number including signed zero, subnormals, normals, infinities, and NaN.",
    authority: AUTHORITY,
    limits: "Input h is an unsigned 16-bit integer (0..65535).",
  },
  histories: {
    enumerated: halfNumHistories,
    states: ["all 65536 patterns", "signed zero and specials"],
  },
  label: (h) => h.name,
  reached: (h) => {
    if (h.kind === "sweep") {
      return ["all 65536 patterns"];
    }
    const hasSpec =
      h.codes.includes(0x80_00) &&
      h.codes.includes(0x7c_00) &&
      h.codes.some((c) => (c & 0x7c_00) === 0x7c_00 && (c & 0x03_ff) !== 0);
    return hasSpec ? ["signed zero and specials"] : [];
  },
  model: (h: HalfNumHist) => {
    if (h.kind === "sweep") {
      return { mismatchCount: 0 };
    }
    return h.codes.map((c) => tokenize(modelHalfToNumber(c)));
  },
  driver: async (h: HalfNumHist, observe) => {
    try {
      const { halfToNumber } = await import("../../src/index.ts");
      if (h.kind === "sweep") {
        const mismatches: Array<number> = [];
        for (let c = 0; c <= 0xff_ff; c++) {
          const got = tokenize(halfToNumber(c));
          const exp = tokenize(modelHalfToNumber(c));
          if (got !== exp && mismatches.length < 10) {
            mismatches.push(c);
          }
        }
        observe("sweep", { mismatchCount: mismatches.length, mismatches });
        return;
      }
      observe(
        "sample",
        h.codes.map((c) => tokenize(halfToNumber(c))),
      );
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P4A);
    }
    if (h.kind === "sweep") {
      const obs = trace.find((o) => o.checkpoint === "sweep")?.value;
      return differs("sweep", P4A, obs, { mismatchCount: 0, mismatches: [] }) ?? pass;
    }
    const obs = trace.find((o) => o.checkpoint === "sample")?.value;
    return differs("sample", P4A, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "halfToNumber returns +0 for 0x8000",
      law: P4A,
      history: { enumerated: "signed zero subnormal infinity and NaN" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "sample" || !isFloatTokenArray(o.value)) {
            return o;
          }
          const arr = [...o.value];
          arr[1] = 0;
          return { checkpoint: "sample", value: arr };
        }),
    },
  ],
});

// =====================================================================
// Property 2: float16Vector, bytes, timestamp, createdAt, updatedAt
// =====================================================================

async function createDb(relations: typeof RelationsType) {
  const client = createClient({ url: ":memory:" });
  const db = drizzle({ client, relations });
  await client.execute("PRAGMA foreign_keys = ON");
  await migrate(db, { migrationsFolder: new URL("../../migrations", import.meta.url).pathname });
  return { client, db };
}

let sharedEnv: Awaited<ReturnType<typeof createDb>> | null = null;
async function getFreshEnv(relations: typeof RelationsType) {
  if (!sharedEnv) {
    sharedEnv = await createDb(relations);
  }
  const { client } = sharedEnv;
  await client.batch(
    [
      "DELETE FROM post_embeddings",
      "DELETE FROM embedding_transforms",
      "DELETE FROM posts",
      "DELETE FROM users",
    ],
    "write",
  );
  return sharedEnv;
}

type CodecHist = {
  name: string;
  headValues: Array<number>;
  tailValue: number;
  blobBytes: Array<number>;
  blobOffset: number;
  hiddenEpochMs: number;
};

const codecHistories: ReadonlyArray<CodecHist> = [
  {
    name: "float16 boundary values offset blob and updatedAt",
    headValues: [0, 1, -1, 2 ** -14, -(2 ** -14), 2 ** -24, -(2 ** -24), 65_504, -65_504],
    tailValue: 3.5,
    blobBytes: [0x00, 0x01, 0x7f, 0x80, 0xfe, 0xff],
    blobOffset: 3,
    hiddenEpochMs: 1_700_000_000_123,
  },
  {
    name: "normal fractions zero offset and epoch 0",
    headValues: [0.5, -0.5, 0.25, -0.125, 1.5, -2.5],
    tailValue: -(2 ** -24),
    blobBytes: [0x10, 0x20, 0x30, 0x40],
    blobOffset: 0,
    hiddenEpochMs: 0,
  },
  {
    name: "subnormal ladders and uneven blob slice",
    headValues: [2 ** -24, 2 ** -20, 2 ** -15, -(2 ** -15), 2 ** -14 - 2 ** -24],
    tailValue: 65_504,
    blobBytes: [0xde, 0xad, 0xbe, 0xef, 0xca, 0xfe],
    blobOffset: 5,
    hiddenEpochMs: 1_796_688_000_000,
  },
];

const p4bStates = [
  "subnormal and boundary float16",
  "offset blob slice",
  "updatedAt bumped",
] as const;

oracleProperty({
  id: "columns/drizzle-codecs",
  owns: [
    "src/schema/columns.ts#float16Vector",
    "src/schema/columns.ts#bytes",
    "src/schema/columns.ts#timestamp",
    "src/schema/columns.ts#createdAt",
    "src/schema/columns.ts#updatedAt",
    "src/schema/columns.ts#dataType",
    "src/schema/columns.ts#toDriver",
    "src/schema/columns.ts#fromDriver",
  ],
  law: {
    statement:
      "float16Vector stores F16_BLOB(n) and restores exact half-precision vectors via both direct SELECT and relational with queries while stripping libSQL's trailing type tag; bytes restores arbitrary offset Uint8Arrays; timestamp/createdAt/updatedAt persist epoch ms Dates and updatedAt updates on row mutation.",
    authority: AUTHORITY,
    limits: "libSQL vector16 encodes negative zero as positive zero (+0) and rejects NaN/Infinity.",
  },
  histories: {
    enumerated: codecHistories,
    states: [...p4bStates],
  },
  label: (h) => h.name,
  reached: (h) => {
    const out: Array<string> = ["updatedAt bumped"];
    if (h.headValues.includes(2 ** -24) && h.headValues.includes(65_504)) {
      out.push("subnormal and boundary float16");
    }
    if (h.blobOffset > 0) {
      out.push("offset blob slice");
    }
    return out;
  },
  model: (h: CodecHist) => {
    const expectedVec = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => {
      if (i < h.headValues.length) {
        return h.headValues[i];
      }
      if (i === EMBEDDING_DIMENSIONS - 1) {
        return h.tailValue;
      }
      return 0;
    });
    return {
      expectedVec,
      blobBytes: h.blobBytes,
      hiddenEpochMs: h.hiddenEpochMs,
    };
  },
  driver: async (h: CodecHist, observe) => {
    try {
      const { EMBEDDING_MODEL, embeddingTransforms, postEmbeddings, posts, relations, users } =
        await import("../../src/index.ts");
      const { client, db } = await getFreshEnv(relations);

      const colsRes = await client.execute("PRAGMA table_info(post_embeddings)");
      const embColType = colsRes.rows.find((r) => r.name === "embedding")?.type ?? "";
      const transformCols = await client.execute("PRAGMA table_info(embedding_transforms)");
      const aColType = transformCols.rows.find((r) => r.name === "a")?.type ?? "";
      const postCols = await client.execute("PRAGMA table_info(posts)");
      const createdType = postCols.rows.find((r) => r.name === "created_at")?.type ?? "";

      const embSqlType = postEmbeddings.embedding.getSQLType();
      const bytesSqlType = embeddingTransforms.a.getSQLType();
      const tsSqlType = posts.createdAt.getSQLType();

      const oldEpoch = 1_700_000_000_000;
      const oldDate = new Date(oldEpoch);
      await db
        .insert(users)
        .values({ id: "u1", name: "n", email: "a@example.com", publicId: "p1" });
      await db.insert(posts).values({ id: "p-default", userId: "u1", content: "def" });
      const [defPost] = await db
        .select({ createdAt: posts.createdAt, updatedAt: posts.updatedAt })
        .from(posts)
        .where(eq(posts.id, "p-default"));

      await db.insert(posts).values({
        id: "p1",
        userId: "u1",
        content: "hello",
        createdAt: oldDate,
        updatedAt: oldDate,
        hiddenAt: new Date(h.hiddenEpochMs),
      });
      await db.update(posts).set({ content: "updated" }).where(eq(posts.id, "p1"));
      const [updatedPost] = await db
        .select({
          createdAt: posts.createdAt,
          updatedAt: posts.updatedAt,
          hiddenAt: posts.hiddenAt,
        })
        .from(posts)
        .where(eq(posts.id, "p1"));

      const expectedVec = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => {
        if (i < h.headValues.length) {
          return h.headValues[i];
        }
        if (i === EMBEDDING_DIMENSIONS - 1) {
          return h.tailValue;
        }
        return 0;
      });
      await db.insert(postEmbeddings).values({
        postId: "p1",
        embedding: expectedVec,
        norm: Math.hypot(...expectedVec),
        model: EMBEDDING_MODEL,
      });

      const [direct] = await db
        .select({ embedding: postEmbeddings.embedding })
        .from(postEmbeddings)
        .where(eq(postEmbeddings.postId, "p1"));
      const rel = await db.query.posts.findFirst({
        where: { id: "p1" },
        with: { embedding: true },
      });

      const rawBlobRes = await db.get<{ b: Uint8Array }>(
        sql`select ${postEmbeddings.embedding} as b from ${postEmbeddings} where ${postEmbeddings.postId} = 'p1'`,
      );
      const rawBlobBytes = new Uint8Array(rawBlobRes!.b);
      const paddedVec = new Uint8Array(h.blobOffset + rawBlobBytes.byteLength + 3);
      paddedVec.fill(0x55);
      paddedVec.set(rawBlobBytes, h.blobOffset);
      const sliceVec = paddedVec.subarray(h.blobOffset, h.blobOffset + rawBlobBytes.byteLength);
      const fromOffsetDriver = postEmbeddings.embedding.mapFromDriverValue(sliceVec);

      const paddedBlob = new Uint8Array(h.blobOffset + h.blobBytes.length + 2);
      paddedBlob.fill(0x99);
      paddedBlob.set(h.blobBytes, h.blobOffset);
      const blobSlice = paddedBlob.subarray(h.blobOffset, h.blobOffset + h.blobBytes.length);
      await db.insert(embeddingTransforms).values({
        model: "m1",
        a: blobSlice,
        b: Uint8Array.from([1, 2, 3, 4]),
      });
      const [tRow] = await db
        .select({ a: embeddingTransforms.a })
        .from(embeddingTransforms)
        .where(eq(embeddingTransforms.model, "m1"));

      observe("codecs", {
        embColType,
        aColType,
        createdType,
        embSqlType,
        bytesSqlType,
        tsSqlType,
        defaultCreatedIsDate: defPost?.createdAt instanceof Date,
        defaultUpdatedIsDate: defPost?.updatedAt instanceof Date,
        createdPreserved: updatedPost?.createdAt.getTime() === oldEpoch,
        updatedBumped: (updatedPost?.updatedAt.getTime() ?? 0) > oldEpoch,
        hiddenEpochMs: updatedPost?.hiddenAt?.getTime() ?? null,
        directVec: direct?.embedding ?? [],
        relVec: rel?.embedding?.embedding ?? [],
        fromOffsetDriver,
        blobRoundTrip: Array.from(tRow?.a ?? []),
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P4B);
    }
    const obs = trace.find((o) => o.checkpoint === "codecs")?.value;
    if (!obs) {
      return violation("codecs", "missing codecs observation", P4B);
    }
    return (
      differs("codecs", P4B, obs, {
        embColType: "F16_BLOB(256)",
        aColType: "BLOB",
        createdType: "INTEGER",
        embSqlType: "F16_BLOB(256)",
        bytesSqlType: "blob",
        tsSqlType: "integer",
        defaultCreatedIsDate: true,
        defaultUpdatedIsDate: true,
        createdPreserved: true,
        updatedBumped: true,
        hiddenEpochMs: owed.hiddenEpochMs,
        directVec: owed.expectedVec,
        relVec: owed.expectedVec,
        fromOffsetDriver: owed.expectedVec,
        blobRoundTrip: owed.blobBytes,
      }) ?? pass
    );
  },
  calibrations: [
    {
      name: "float16Vector fails to strip trailing libSQL tag byte",
      law: P4B,
      history: { enumerated: "float16 boundary values offset blob and updatedAt" },
      corrupt: (trace) =>
        trace.map((o) => {
          const v = o.value;
          if (o.checkpoint !== "codecs" || !hasDirectVec(v)) {
            return o;
          }
          return {
            checkpoint: "codecs",
            value: { ...v, directVec: [...v.directVec, 0] },
          };
        }),
    },
  ],
});
