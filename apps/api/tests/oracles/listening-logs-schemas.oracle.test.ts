/**
 * This oracle owns listening-log validation and output schemas for Recoda,
 * checked against an independent Gregorian calendar model and Zod schema contracts.
 * It owns `src/listening-logs/schemas.ts#dateKeySchema`,
 * `src/listening-logs/schemas.ts#createListeningLogInput`,
 * `src/listening-logs/schemas.ts#listListeningLogsQuery`, and
 * `src/listening-logs/schemas.ts#listeningLogOutput`.
 *
 * ```ts
 * dateKeySchema.safeParse("0099-12-31")                 // → ok (real Gregorian dates 0001..9999)
 * dateKeySchema.safeParse("0000-01-01")                 // → rejected (year 0000 excluded)
 * listListeningLogsQuery.safeParse({ from, to })        // → ok iff both valid, from <= to, and day diff <= 62; invalid date yields only date errors
 * createListeningLogInput.safeParse({ songId, isrc, listenedOn, dedupe }) // → uppercases 12-char ISRC
 * listeningLogOutput.safeParse(row)                     // → strips internal columns and rejects Invalid Date
 * ```
 *
 * Why can `0001`–`0099` dates or bad query strings misbehave? `Date.UTC(y, m - 1, d)` adds
 * 1900 to years `0..99`, rejecting real historical years `0001..0099`, while chained
 * object `.refine` checks run even when `from` or `to` failed `dateKeySchema` and emit
 * misleading range errors alongside the format error.
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import fc from "fast-check";

const AUTHORITY =
  "apps/api/src/listening-logs/schemas.ts; apps/api/src/listening-logs/schemas.test.ts; " +
  "apps/api/tests/posts/schemas.test.ts; " +
  "Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: dateKeySchema accepts valid Gregorian dates 0001..9999 (excluding 0000) and listListeningLogsQuery suppresses spurious range errors when from/to are invalid.";

const SEEDS = [20_261_208];
const P1 = "P1 listening-log schemas";

// --- Independent Gregorian calendar reference (no Date / Date.UTC / Date.parse) ---

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  const days = [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return days[m - 1] ?? 0;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseCalendar(s: string): { y: number; m: number; d: number } | null {
  const match = DATE_RE.exec(s);
  if (!match) {
    return null;
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < 1 || m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) {
    return null;
  }
  return { y, m, d };
}

/** Howard Hinnant days-from-civil algorithm (exact integer day count). */
function daysFromCivil(y: number, m: number, d: number): number {
  const adjY = y - (m <= 2 ? 1 : 0);
  const era = Math.floor(adjY / 400);
  const yoe = adjY - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146_097 + doe - 719_468;
}

function validateDateKeyModel(s: string): { ok: true } | { ok: false; issue: string } {
  if (!DATE_RE.test(s)) {
    return { ok: false, issue: "日付は YYYY-MM-DD 形式で指定してください" };
  }
  if (!parseCalendar(s)) {
    return { ok: false, issue: "存在する日付を指定してください" };
  }
  return { ok: true };
}

type SchemaHist =
  | { kind: "dateKey"; value: string }
  | { kind: "query"; from: string; to: string }
  | {
      kind: "createInput";
      songId: string;
      isrc: string;
      listenedOn: string;
      dedupe: boolean | undefined;
    }
  | { kind: "output"; validCreatedAt: boolean };

const dateSampleArb = fc.constantFrom(
  "2026-11-22",
  "2024-02-29",
  "2000-02-29",
  "1900-02-29",
  "2026-02-29",
  "2026-02-30",
  "2026-04-31",
  "0000-01-01",
  "0001-01-01",
  "0001-02-29",
  "0004-02-29",
  "0050-06-15",
  "0099-12-31",
  "0100-01-01",
  "1970-01-01",
  "9999-12-31",
  "2026-00-01",
  "2026-01-00",
  "2026-13-01",
  "2026-1-01",
  "2026/01/01",
  " 2026-01-01",
  "bad",
  "2026-01-01",
  "2026-03-04",
  "2026-03-05",
  "2024-01-01",
  "2024-03-03",
  "2024-03-04",
  "0050-01-01",
  "0050-03-04",
);

const randomFormattedDateArb = fc
  .tuple(
    fc.integer({ min: 0, max: 9999 }),
    fc.integer({ min: 0, max: 13 }),
    fc.integer({ min: 0, max: 32 }),
  )
  .map(
    ([y, m, d]) =>
      `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    (s) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
      if (!m) {
        throw new Error("not YYYY-MM-DD");
      }
      return [Number(m[1]), Number(m[2]), Number(m[3])] as [number, number, number];
    },
  );

const dateStrArb = fc.oneof(dateSampleArb, randomFormattedDateArb, fc.string({ maxLength: 14 }));

const schemaHistArb: fc.Arbitrary<SchemaHist> = fc.oneof(
  fc.record({ kind: fc.constant("dateKey" as const), value: dateStrArb }),
  fc.record({ kind: fc.constant("query" as const), from: dateStrArb, to: dateStrArb }),
  fc.record({
    kind: fc.constant("createInput" as const),
    songId: fc.constantFrom("1679278167", "", "abc"),
    isrc: fc.constantFrom("jpxx02000001", "JPP302300157", "short", "TOO_LONG_ISRC_VALUE"),
    listenedOn: dateStrArb,
    dedupe: fc.option(fc.boolean(), { nil: undefined }),
  }),
  fc.record({ kind: fc.constant("output" as const), validCreatedAt: fc.boolean() }),
);

const p1States = [
  "years 0001-0099 valid",
  "year 0000 rejected",
  "month out of range",
  "leap vs non-leap feb 29",
  "query same day",
  "query diff 62 vs 63",
  "invalid query no range issues",
  "isrc uppercased",
  "output strips and checks date",
] as const;

oracleProperty({
  id: "listening-logs/schemas",
  owns: [
    "src/listening-logs/schemas.ts#parseDateKeyMs",
    "src/listening-logs/schemas.ts#isrc",
    "src/listening-logs/schemas.ts#dateKeySchema",
    "src/listening-logs/schemas.ts#createListeningLogInput",
    "src/listening-logs/schemas.ts#listListeningLogsQuery",
    "src/listening-logs/schemas.ts#listeningLogOutput",
  ],
  law: {
    statement:
      "dateKeySchema accepts exact Gregorian dates in 0001..9999 and rejects year 0000 and impossible dates; listListeningLogsQuery accepts valid pairs with from <= to and diff <= 62 days without emitting spurious range errors on invalid dates; createListeningLogInput uppercases 12-char ISRC; listeningLogOutput strips extra fields and rejects Invalid Date.",
    authority: AUTHORITY,
    limits: "dateKey format is fixed-width 4-digit year, 2-digit month, 2-digit day.",
  },
  histories: {
    arbitrary: schemaHistArb,
    states: [...p1States],
    runs: 200,
    fixedSeeds: SEEDS,
    constructed: [
      {
        name: "early year 0099-12-31 valid",
        enters: ["years 0001-0099 valid"],
        build: (): SchemaHist => ({ kind: "dateKey", value: "0099-12-31" }),
      },
      {
        name: "year 0000-01-01 rejected",
        enters: ["year 0000 rejected"],
        build: (): SchemaHist => ({ kind: "dateKey", value: "0000-01-01" }),
      },
      {
        name: "month 13 rejected",
        enters: ["month out of range"],
        build: (): SchemaHist => ({ kind: "dateKey", value: "2026-13-01" }),
      },
      {
        name: "non-leap 1900-02-29 rejected",
        enters: ["leap vs non-leap feb 29"],
        build: (): SchemaHist => ({ kind: "dateKey", value: "1900-02-29" }),
      },
      {
        name: "leap 2000-02-29 accepted",
        enters: ["leap vs non-leap feb 29"],
        build: (): SchemaHist => ({ kind: "dateKey", value: "2000-02-29" }),
      },
      {
        name: "query same day boundary accepted",
        enters: ["query same day"],
        build: (): SchemaHist => ({ kind: "query", from: "2026-01-01", to: "2026-01-01" }),
      },
      {
        name: "query 62-day boundary accepted",
        enters: ["query diff 62 vs 63"],
        build: (): SchemaHist => ({ kind: "query", from: "2026-01-01", to: "2026-03-04" }),
      },
      {
        name: "query 63-day boundary rejected",
        enters: ["query diff 62 vs 63"],
        build: (): SchemaHist => ({ kind: "query", from: "2026-01-01", to: "2026-03-05" }),
      },
      {
        name: "invalid date suppresses spurious range errors",
        enters: ["invalid query no range issues"],
        build: (): SchemaHist => ({ kind: "query", from: "bad", to: "2026-01-01" }),
      },
      {
        name: "create input uppercases isrc",
        enters: ["isrc uppercased"],
        build: (): SchemaHist => ({
          kind: "createInput",
          songId: "1679278167",
          isrc: "jpxx02000001",
          listenedOn: "2026-11-22",
          dedupe: true,
        }),
      },
      {
        name: "output valid and invalid createdAt",
        enters: ["output strips and checks date"],
        build: (): SchemaHist => ({ kind: "output", validCreatedAt: false }),
      },
    ],
  },
  reached: (h) => {
    const out: Array<string> = [];
    if (h.kind === "dateKey") {
      if (h.value === "0099-12-31" || h.value === "0001-01-01") {
        out.push("years 0001-0099 valid");
      }
      if (h.value === "0000-01-01") {
        out.push("year 0000 rejected");
      }
      if (h.value === "2026-13-01") {
        out.push("month out of range");
      }
      if (h.value === "1900-02-29" || h.value === "2000-02-29" || h.value === "2024-02-29") {
        out.push("leap vs non-leap feb 29");
      }
    } else if (h.kind === "query") {
      const f = parseCalendar(h.from);
      const t = parseCalendar(h.to);
      if (!f || !t) {
        out.push("invalid query no range issues");
      } else {
        const diff = daysFromCivil(t.y, t.m, t.d) - daysFromCivil(f.y, f.m, f.d);
        if (diff === 0) {
          out.push("query same day");
        }
        if (diff === 62 || diff === 63) {
          out.push("query diff 62 vs 63");
        }
      }
    } else if (h.kind === "createInput") {
      if (h.isrc === "jpxx02000001" && parseCalendar(h.listenedOn)) {
        out.push("isrc uppercased");
      }
    } else if (h.kind === "output") {
      out.push("output strips and checks date");
    }
    return out;
  },
  model: (h: SchemaHist) => {
    if (h.kind === "dateKey") {
      const v = validateDateKeyModel(h.value);
      return v.ok ? { ok: true, value: h.value } : { ok: false, issues: [v.issue] };
    }
    if (h.kind === "query") {
      const vf = validateDateKeyModel(h.from);
      const vt = validateDateKeyModel(h.to);
      if (!vf.ok || !vt.ok) {
        const issues: Array<string> = [];
        if (!vf.ok) {
          issues.push(vf.issue);
        }
        if (!vt.ok) {
          issues.push(vt.issue);
        }
        return { ok: false, issues };
      }
      const cf = parseCalendar(h.from)!;
      const ct = parseCalendar(h.to)!;
      const diff = daysFromCivil(ct.y, ct.m, ct.d) - daysFromCivil(cf.y, cf.m, cf.d);
      if (diff < 0) {
        return { ok: false, issues: ["from は to 以前の日付にしてください"] };
      }
      if (diff > 62) {
        return { ok: false, issues: ["取得範囲は最大 62 日間までです"] };
      }
      return { ok: true, from: h.from, to: h.to };
    }
    if (h.kind === "createInput") {
      const vl = validateDateKeyModel(h.listenedOn);
      if (h.isrc.length !== 12 || !vl.ok) {
        return { ok: false };
      }
      return {
        ok: true,
        songId: h.songId,
        isrc: h.isrc.toUpperCase(),
        listenedOn: h.listenedOn,
        dedupe: h.dedupe,
      };
    }
    return { ok: h.validCreatedAt };
  },
  driver: async (h: SchemaHist, observe) => {
    try {
      const { dateKeySchema, createListeningLogInput, listListeningLogsQuery, listeningLogOutput } =
        await import("../../src/listening-logs/schemas.ts");

      if (h.kind === "dateKey") {
        const res = dateKeySchema.safeParse(h.value);
        observe(
          "parsed",
          res.success
            ? { ok: true, value: res.data }
            : { ok: false, issues: res.error.issues.map((i) => i.message) },
        );
        return;
      }

      if (h.kind === "query") {
        const res = listListeningLogsQuery.safeParse({ from: h.from, to: h.to });
        observe(
          "parsed",
          res.success
            ? { ok: true, from: res.data.from, to: res.data.to }
            : { ok: false, issues: res.error.issues.map((i) => i.message) },
        );
        return;
      }

      if (h.kind === "createInput") {
        const res = createListeningLogInput.safeParse({
          songId: h.songId,
          isrc: h.isrc,
          listenedOn: h.listenedOn,
          dedupe: h.dedupe,
        });
        observe(
          "parsed",
          res.success
            ? {
                ok: true,
                songId: res.data.songId,
                isrc: res.data.isrc,
                listenedOn: res.data.listenedOn,
                dedupe: res.data.dedupe,
              }
            : { ok: false },
        );
        return;
      }

      const row = {
        id: "log1",
        listenedOn: "2026-11-22",
        createdAt: new Date(h.validCreatedAt ? 1_700_000_000_000 : Number.NaN),
        userId: "internal-user",
        songIsrc: "INTERNALISRC",
        song: {
          isrc: "JPP302300157",
          appleSongId: "1679278167",
          title: "曲",
          artistName: "歌手",
          albumName: null,
          durationMs: 200_000,
          artworkUrl: null,
          url: null,
          artistIds: ["a1"],
          fetchedAt: new Date(1_700_000_000_000),
        },
      };
      const res = listeningLogOutput.safeParse(row);
      observe(
        "parsed",
        res.success
          ? {
              ok: true,
              keys: Object.keys(res.data).sort(),
              songKeys: Object.keys(res.data.song).sort(),
              createdAtMs: res.data.createdAt.getTime(),
            }
          : { ok: false },
      );
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, P1);
    }
    const obs = trace.find((o) => o.checkpoint === "parsed")?.value;
    if (!obs) {
      return violation("parsed", "missing parsed observation", P1);
    }
    if (h.kind === "output") {
      if (!h.validCreatedAt) {
        return differs("parsed", P1, obs, { ok: false }) ?? pass;
      }
      return (
        differs("parsed", P1, obs, {
          ok: true,
          keys: ["createdAt", "id", "listenedOn", "song"],
          songKeys: [
            "albumName",
            "appleSongId",
            "artistName",
            "artworkUrl",
            "durationMs",
            "isrc",
            "title",
            "url",
          ],
          createdAtMs: 1_700_000_000_000,
        }) ?? pass
      );
    }
    return differs("parsed", P1, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "dateKeySchema rejects year 0099 due to Date.UTC",
      law: P1,
      history: { constructed: "early year 0099-12-31 valid" },
      corrupt: () => [
        { checkpoint: "parsed", value: { ok: false, issues: ["存在する日付を指定してください"] } },
      ],
    },
    {
      name: "listListeningLogsQuery adds spurious range errors on invalid date",
      law: P1,
      history: { constructed: "invalid date suppresses spurious range errors" },
      corrupt: () => [
        {
          checkpoint: "parsed",
          value: {
            ok: false,
            issues: [
              "日付は YYYY-MM-DD 形式で指定してください",
              "from は to 以前の日付にしてください",
              "取得範囲は最大 62 日間までです",
            ],
          },
        },
      ],
    },
  ],
});
