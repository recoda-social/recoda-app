/**
 * This oracle owns author pagination cursors for Recoda, checked on the strings
 * produced by `encodePostCursor` and the parse results of `listPostsQuery`.
 * It owns `src/posts/schemas.ts#listPostsQuery` and `src/posts/schemas.ts#encodePostCursor`.
 *
 * ```ts
 * listPostsQuery.safeParse({ cursor: encodePostCursor({ createdAt, id }) }) // → { cursor: { createdAt, id } } when createdAt is in [0, 8_640_000_000_000_000] ms and id is [a-z0-9]+
 * listPostsQuery.safeParse({ cursor: "8640000000000001_p1" })               // → rejected (never produces Invalid Date)
 * listPostsQuery.safeParse({})                                             // → { cursor: undefined }
 * ```
 *
 * Why can a regex-valid cursor still crash pagination? Matching `/^\d+_[a-z0-9]+$/`
 * allows timestamps beyond JavaScript's `Date` range (`8.64e15` ms), which parse
 * into `Invalid Date` and cause a 500 error in the database query unless bounded.
 *
 * The law. Cursor round-trip and validation (P4): for every `Date` in
 * `[0, 8_640_000_000_000_000]` ms and lowercase-alphanumeric `id`, `encodePostCursor`
 * round-trips through `listPostsQuery`; `undefined` parses as `{ cursor: undefined }`;
 * every malformed string or out-of-range timestamp is rejected without producing
 * `Invalid Date` or throwing.
 *
 * The model validates the cursor string format and numeric timestamp bound directly.
 * The driver loads `schemas.ts` inside its execution block so any broken module-level
 * schema composition is captured as a driver observation rather than a load crash.
 *
 * Limits. Cursor format is non-negative epoch milliseconds followed by `_[a-z0-9]+`.
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import fc from "fast-check";

const AUTHORITY =
  "apps/api/src/posts/schemas.ts#listPostsQuery,encodePostCursor; " +
  "apps/api/src/users/routes.ts:161-165; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: listPostsQuery must reject out-of-range Date cursor timestamps.";

const SEEDS = [20_261_208];
const MAX_DATE_MS = 8_640_000_000_000_000;
const P4 = "P4 cursor round-trip and validation";

type ParsedObservation = { ok: unknown; validDate: unknown; ms: unknown; id: unknown };

const readParsedObservation = (v: unknown): ParsedObservation | undefined =>
  typeof v === "object" && v !== null
    ? {
        ok: "ok" in v ? v.ok : undefined,
        validDate: "validDate" in v ? v.validDate : undefined,
        ms: "ms" in v ? v.ms : undefined,
        id: "id" in v ? v.id : undefined,
      }
    : undefined;

type CursorHist =
  | { kind: "roundtrip"; ms: number; id: string }
  | { kind: "raw"; cursor: string | undefined };

const idChar = fc.constantFrom(..."0123456789abcdefghijklmnopqrstuvwxyz".split(""));
const validIdArb = fc.array(idChar, { minLength: 1, maxLength: 24 }).map(
  (chars) => chars.join(""),
  (s) => String(s).split(""),
);

const validMsArb = fc.oneof(
  fc.constantFrom(0, 1, 1_700_000_000_000, MAX_DATE_MS),
  fc.integer({ min: 0, max: MAX_DATE_MS }),
);

const rawCursorArb = fc.oneof(
  fc.constant(undefined),
  fc.constantFrom(
    "0_p00",
    "1700000000000_abc123",
    `${MAX_DATE_MS}_p00`,
    `${MAX_DATE_MS + 1}_p1`,
    "999999999999999999999999_p1",
    "-1_p1",
    "100_ABC",
    "100_",
    "_abc",
    "abc_123",
    "100",
    " 100_abc",
    "100_abc ",
    "",
  ),
  fc.string({ unit: "binary", minLength: 0, maxLength: 32 }),
);

const cursorArb: fc.Arbitrary<CursorHist> = fc.oneof(
  fc.record({ kind: fc.constant("roundtrip" as const), ms: validMsArb, id: validIdArb }),
  fc.record({ kind: fc.constant("raw" as const), cursor: rawCursorArb }),
);

const CURSOR_RE = /^(\d+)_([a-z0-9]+)$/;
function modelCursor(h: CursorHist): { ok: true; ms?: number; id?: string } | { ok: false } {
  if (h.kind === "roundtrip") {
    return { ok: true, ms: h.ms, id: h.id };
  }
  if (h.cursor === undefined) {
    return { ok: true };
  }
  const m = CURSOR_RE.exec(h.cursor);
  if (!m) {
    return { ok: false };
  }
  const ms = Number(m[1]);
  if (!Number.isFinite(ms) || ms < 0 || ms > MAX_DATE_MS) {
    return { ok: false };
  }
  return { ok: true, ms, id: m[2] };
}

async function driverCursor(h: CursorHist, observe: (checkpoint: string, value: unknown) => void) {
  try {
    const { encodePostCursor, listPostsQuery } = await import("../../src/posts/schemas.ts");
    const cursor =
      h.kind === "roundtrip" ? encodePostCursor({ createdAt: new Date(h.ms), id: h.id }) : h.cursor;
    const parsed = listPostsQuery.safeParse(cursor === undefined ? {} : { cursor });
    if (!parsed.success) {
      observe("parsed", { ok: false });
      return;
    }
    const c = parsed.data.cursor;
    if (!c) {
      observe("parsed", { ok: true });
      return;
    }
    const ms = c.createdAt.getTime();
    observe("parsed", {
      ok: true,
      validDate: !Number.isNaN(ms),
      ms,
      id: c.id,
    });
  } catch (error) {
    observe("threw", String(error));
  }
}

const p4States = [
  "zero epoch",
  "max valid date",
  "overflow date +1",
  "negative ms",
  "uppercase id",
  "missing cursor",
] as const;

oracleProperty({
  id: "posts-lifecycle/cursor",
  owns: ["src/posts/schemas.ts#listPostsQuery", "src/posts/schemas.ts#encodePostCursor"],
  law: {
    statement:
      "For every Date in [0, 8_640_000_000_000_000] ms and lowercase-alphanumeric id, encodePostCursor round-trips through listPostsQuery; every malformed string or out-of-range timestamp is rejected without producing Invalid Date.",
    authority: AUTHORITY,
    limits: "Cursor format is non-negative epoch milliseconds followed by _[a-z0-9]+.",
  },
  histories: {
    arbitrary: cursorArb,
    states: [...p4States],
    runs: 200,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "zero epoch",
        enters: ["zero epoch"],
        build: (): CursorHist => ({ kind: "roundtrip", ms: 0, id: "p00" }),
      },
      {
        name: "max valid date",
        enters: ["max valid date"],
        build: (): CursorHist => ({ kind: "roundtrip", ms: MAX_DATE_MS, id: "p00" }),
      },
      {
        name: "overflow date +1",
        enters: ["overflow date +1"],
        build: (): CursorHist => ({ kind: "raw", cursor: `${MAX_DATE_MS + 1}_p1` }),
      },
      {
        name: "negative ms",
        enters: ["negative ms"],
        build: (): CursorHist => ({ kind: "raw", cursor: "-1_p1" }),
      },
      {
        name: "uppercase id",
        enters: ["uppercase id"],
        build: (): CursorHist => ({ kind: "raw", cursor: "100_ABC" }),
      },
      {
        name: "missing cursor",
        enters: ["missing cursor"],
        build: (): CursorHist => ({ kind: "raw", cursor: undefined }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "roundtrip") {
      if (h.ms === 0) {
        out.push("zero epoch");
      }
      if (h.ms === MAX_DATE_MS) {
        out.push("max valid date");
      }
    } else {
      if (h.cursor === undefined) {
        out.push("missing cursor");
      }
      if (h.cursor === `${MAX_DATE_MS + 1}_p1`) {
        out.push("overflow date +1");
      }
      if (h.cursor === "-1_p1") {
        out.push("negative ms");
      }
      if (h.cursor === "100_ABC") {
        out.push("uppercase id");
      }
    }
    return out;
  },
  model: modelCursor,
  driver: driverCursor,
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const t = trace.find((o) => o.checkpoint === "threw");
    if (t) {
      return violation("threw", `call threw: ${String(t.value)}`, P4);
    }
    const obs = trace.find((o) => o.checkpoint === "parsed");
    if (!obs) {
      return violation("parsed", "missing parsed observation", P4);
    }
    const val = readParsedObservation(obs.value);
    if (!val) {
      return violation("parsed", "parsed observation is not an object", P4);
    }
    if (!owed.ok) {
      return differs("parsed", P4, val.ok, false, "accepted invalid cursor") ?? pass;
    }
    if (!val.ok) {
      return violation("parsed", "rejected valid cursor", P4, { actual: val, expected: owed });
    }
    if (owed.ms === undefined) {
      return differs("parsed", P4, val.ms, undefined) ?? pass;
    }
    if (!val.validDate) {
      return violation("parsed", "produced Invalid Date", P4);
    }
    return differs("parsed", P4, { ms: val.ms, id: val.id }, { ms: owed.ms, id: owed.id }) ?? pass;
  },
  calibrations: [
    {
      name: "accepted overflow cursor",
      law: P4,
      history: { constructed: "overflow date +1" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "parsed"
            ? {
                checkpoint: "parsed",
                value: { ok: true, validDate: false, ms: Number.NaN, id: "p1" },
              }
            : o,
        ),
    },
  ],
});
