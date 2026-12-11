/**
 * This oracle owns website chat & listening pure helpers:
 * - `src/chat/history-groups.ts`
 * - `src/chat/listening/calendar-utils.ts`
 * - `src/chat/draft-assist-copy.ts`
 * - `src/chat/song-trigger.ts` (`normalizeSongTriggerDraft`, `parseSongTrigger`)
 *
 * ```ts
 * groupPostsByDate(posts, now)              // -> date-bucketed groups with Japanese labels & padded keys
 * calendar-utils                            // -> valid YYYY-MM-DD keys, Sunday-Saturday grids, matching labels
 * pickEmptyHintAngles / pickAssistMessage   // -> bounded counts, safe random index, non-repeating picks
 * normalizeSongTriggerDraft / parseSongTrigger // -> @// trigger extraction & whitespace normalization
 * ```
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import type { PostView } from "#/lib/posts";
import type { AssistPopupId, EmptyHintAngle } from "#/lib/draft-assist";

const AUTHORITY =
  "apps/website/src/chat/history-groups.ts; apps/website/src/chat/listening/calendar-utils.ts; " +
  "apps/website/src/chat/draft-assist-copy.ts; apps/website/src/chat/use-composer-draft.ts; " +
  String.raw`Decision by Kimura Yusuke (GitHub Ucekay), 2026-12-08: pad years to 4 digits, use UTC day diff in history-groups, keep formatJapaneseDate & out-of-range month grids self-consistent, clamp negative pickEmptyHintAngles count, and handle fullwidth spaces/tabs/\r in parseSongTrigger.`;

const L_HIST =
  "W4 groupPostsByDate groups posts in local calendar date order with 4-digit year keys and accurate 今日/昨日/date labels";
const L_CAL =
  "W5 calendar-utils produce 4-digit YYYY-MM-DD keys, self-consistent month/week grids and weekday labels, and sanitize invalid keys";
const L_COPY =
  "W6 draft-assist-copy clamps requested counts >= 0, avoids immediate repeats, and stays in bounds for extreme random values";
const L_TRIG =
  "W7 parseSongTrigger and normalizeSongTriggerDraft handle @// triggers, 60-char & 4-space limits (ASCII/tab/fullwidth), and CR/LF newlines";

const verifyGrid = (
  cells: ReadonlyArray<{
    dateKey: string;
    day: number;
    inCurrentMonth: boolean;
    isToday: boolean;
    weekday: number;
  }>,
  monthPrefix: string,
  todayKey: string,
) =>
  cells.every(
    (c, idx) =>
      c.day === Number(c.dateKey.slice(8, 10)) &&
      c.inCurrentMonth === c.dateKey.startsWith(monthPrefix) &&
      c.isToday === (c.dateKey === todayKey) &&
      c.weekday === idx % 7,
  );

/**
 * pickEmptyPlaceholder は、型の上では EmptyHintAngle だけを受け取るが、実行時に知らない角度が届いても
 * 壊れないことを確かめる。その知らない角度を EmptyHintAngle として通す述語。
 */
function passesAsEmptyHintAngle(angle: string): angle is EmptyHintAngle {
  return typeof angle === "string";
}

function makePost(id: string, createdAt: string): PostView {
  return {
    id,
    content: "test",
    createdAt,
    visibility: "public",
    likeCount: 0,
    likedByMe: false,
    author: { publicId: "u1", name: "User", image: null },
    song: null,
  };
}

// =====================================================================
// Property 1: groupPostsByDate
// =====================================================================

const HIST_CASES = ["groupingLabelsAndPadding"] as const;

oracleProperty({
  id: "website/history-date-grouping",
  owns: ["src/chat/history-groups.ts"],
  law: {
    statement:
      "groupPostsByDate returns [] for empty input, preserves order, buckets identical YYYY-MM-DD dates (with 4-digit zero-padded years), computes day differences across month/year boundaries cleanly, labels 今日/昨日/M月D日/YYYY年M月D日, and isolates invalid timestamps under 'unknown'/'日付不明'.",
    authority: AUTHORITY,
    limits: "Uses fixed reference Date instances and deterministic ISO inputs.",
  },
  histories: {
    enumerated: HIST_CASES.map((id) => ({ id })),
    states: [...HIST_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const { groupPostsByDate } = await import("./history-groups");

      const emptyDefault = groupPostsByDate([]);
      const jan1Now = new Date(2026, 0, 1, 23, 0, 0);
      const ancient = new Date(0);
      ancient.setFullYear(99, 4, 3);
      ancient.setHours(12, 0, 0, 0);

      const posts = [
        makePost("t1", new Date(2026, 0, 1, 12, 0).toISOString()),
        makePost("t2", new Date(2026, 0, 1, 8, 0).toISOString()),
        makePost("y1", new Date(2025, 11, 31, 22, 0).toISOString()), // yesterday across year boundary!
        makePost("f1", new Date(2026, 0, 5, 10, 0).toISOString()), // future same year
        makePost("f2", new Date(2027, 2, 4, 10, 0).toISOString()), // future year
        makePost("a1", ancient.toISOString()), // year 99 -> 0099-05-03
        makePost("bad1", "not-a-date"),
        makePost("bad2", "also-invalid"),
      ];

      const groups = groupPostsByDate(posts, jan1Now);
      const summary = groups.map(
        (g) => `${g.dateKey}:${g.label}:${g.posts.map((p) => p.id).join("+")}`,
      );

      observe("history", {
        ok:
          emptyDefault.length === 0 &&
          summary.join("|") ===
            "2026-01-01:今日:t1+t2|2025-12-31:昨日:y1|2026-01-05:1月5日:f1|2027-03-04:2027年3月4日:f2|0099-05-03:99年5月3日:a1|unknown:日付不明:bad1+bad2",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_HIST);
    }
    const obs = trace.find((o) => o.checkpoint === "history")?.value;
    if (!obs) {
      return violation("history", "missing history observation", L_HIST);
    }
    return differs("history", L_HIST, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "toLocalDateKey omits leading zero padding on year < 1000",
      law: L_HIST,
      history: { enumerated: "groupingLabelsAndPadding" },
      corrupt: () => [{ checkpoint: "history", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 2: calendar-utils
// =====================================================================

const CAL_CASES = ["parsingShiftingFormattingAndGrids"] as const;

oracleProperty({
  id: "website/calendar-grid-and-dates",
  owns: ["src/chat/listening/calendar-utils.ts"],
  law: {
    statement:
      "calendar-utils formats YYYY-MM-DD with 4-digit padded years, parses valid keys and sanitizes non-positive/missing parts, shifts across month/leap-year/year boundaries, formats weekdays consistent with actual resolved dates, builds Sunday-Saturday grids accurately even for out-of-range monthIndex, and computes week/query ranges consistently.",
    authority: AUTHORITY,
    limits: "Deterministic local calendar Date arithmetic.",
  },
  histories: {
    enumerated: CAL_CASES.map((id) => ({ id })),
    states: [...CAL_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const cal = await import("./listening/calendar-utils");

      const todayDefault = cal.getTodayDateKey();
      const fixedToday = cal.getTodayDateKey(new Date(2026, 10, 5, 14, 0));

      const parsedValid = cal.parseDateKey("2026-03-09");
      const parsedMissing = cal.parseDateKey("2026");
      const parsedZero = cal.parseDateKey("2026-0-15");
      const parsedNeg = cal.parseDateKey("2026-13");
      const currentYear = new Date().getFullYear();

      const shiftChecks =
        cal.shiftDateKey("2024-02-28", 1) === "2024-02-29" &&
        cal.shiftDateKey("2026-02-28", 1) === "2026-03-01" &&
        cal.shiftDateKey("2026-01-01", -1) === "2025-12-31" &&
        cal.shiftDateKey("0500-01-01", 0) === "0500-01-01";

      const fmtValid = cal.formatJapaneseDate("2026-11-22") === "11月22日（日）";
      // 2026-02-31 rolls over in JS Date to 2026-03-03 (火) -> label must match actual resolved date!
      const fmtRollover = cal.formatJapaneseDate("2026-02-31") === "3月3日（火）";
      const heading = cal.formatMonthHeading(2026, 10) === "2026年11月";

      // Feb 2026 starts on Sunday (28 days, 0 trailing, 4 rows = 28 cells)
      const feb2026 = cal.buildMonthGrid(2026, 1, "2026-02-14");
      // Nov 2026 starts on Sunday (30 days, 5 trailing = 35 cells)
      const nov2026 = cal.buildMonthGrid(2026, 10, "2026-11-22");
      // Month index 12 (Jan 2027) -> cells must report 2027-01-* not 2026-13-*
      const jan2027 = cal.buildMonthGrid(2026, 12, "2027-01-01");
      // Month with both leading (May 2026 starts Fri: 5 prev days) and trailing days
      const may2026 = cal.buildMonthGrid(2026, 4, "2026-05-01");
      const may2026LeadToday = cal.buildMonthGrid(2026, 4, "2026-04-28");
      const may2026TrailToday = cal.buildMonthGrid(2026, 4, "2026-06-03");

      const week = cal.getWeekContaining("2026-11-01", "2026-11-02");
      const crossWeek = cal.getWeekContaining("2026-12-02", "2026-12-01");
      const range = cal.getQueryRangeForMonth(2026, 10);

      observe("calendar", {
        ok:
          /^\d{4}-\d{2}-\d{2}$/.test(todayDefault) &&
          fixedToday === "2026-11-05" &&
          parsedValid.year === 2026 &&
          parsedValid.monthIndex === 2 &&
          parsedValid.day === 9 &&
          parsedMissing.year === 2026 &&
          parsedMissing.monthIndex === 0 &&
          parsedMissing.day === 1 &&
          parsedZero.year === 2026 &&
          parsedZero.monthIndex === 0 &&
          parsedZero.day === 15 &&
          parsedNeg.day === 1 &&
          cal.parseDateKey("bad").year === currentYear &&
          shiftChecks &&
          fmtValid &&
          fmtRollover &&
          heading &&
          feb2026.length === 28 &&
          feb2026.every((c) => c.inCurrentMonth) &&
          verifyGrid(feb2026, "2026-02-", "2026-02-14") &&
          feb2026.find((c) => c.isToday)?.dateKey === "2026-02-14" &&
          nov2026.length === 35 &&
          nov2026[0]?.dateKey === "2026-11-01" &&
          nov2026.at(-1)?.dateKey === "2026-12-05" &&
          nov2026.filter((c) => c.inCurrentMonth).length === 30 &&
          jan2027[0]?.dateKey === "2026-12-27" &&
          jan2027.find((c) => c.inCurrentMonth)?.dateKey === "2027-01-01" &&
          may2026.length === 42 &&
          may2026.slice(0, 5).every((c) => !c.inCurrentMonth) &&
          verifyGrid(may2026, "2026-05-", "2026-05-01") &&
          verifyGrid(may2026LeadToday, "2026-05-", "2026-04-28") &&
          verifyGrid(may2026TrailToday, "2026-05-", "2026-06-03") &&
          week.length === 7 &&
          week[0]?.dateKey === "2026-11-01" &&
          week[1]?.isToday === true &&
          week[6]?.dateKey === "2026-11-07" &&
          crossWeek.map((c) => c.dateKey).join(",") ===
            "2026-11-29,2026-11-30,2026-12-01,2026-12-02,2026-12-03,2026-12-04,2026-12-05" &&
          verifyGrid(crossWeek, "2026-12-", "2026-12-01") &&
          range.from === "2026-11-01" &&
          range.to === "2026-12-05",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_CAL);
    }
    const obs = trace.find((o) => o.checkpoint === "calendar")?.value;
    if (!obs) {
      return violation("calendar", "missing calendar observation", L_CAL);
    }
    return differs("calendar", L_CAL, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "formatJapaneseDate renders impossible '2月31日（火）' on rolled-over date",
      law: L_CAL,
      history: { enumerated: "parsingShiftingFormattingAndGrids" },
      corrupt: () => [{ checkpoint: "calendar", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 3: draft-assist-copy
// =====================================================================

const COPY_CASES = ["anglesPlaceholdersAndMessages"] as const;

oracleProperty({
  id: "website/draft-assist-copy",
  owns: ["src/chat/draft-assist-copy.ts"],
  law: {
    statement:
      "pickEmptyHintAngles returns a clamped subset (0 for non-positive count) preserving definition order, pickEmptyPlaceholder excludes currentPlaceholder when alternatives exist, and pickAssistMessage avoids repeating the previous choice and handles extreme random() outputs safely.",
    authority: AUTHORITY,
    limits: "Uses deterministic mock random() functions.",
  },
  histories: {
    enumerated: COPY_CASES.map((id) => ({ id })),
    states: [...COPY_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const copy = await import("./draft-assist-copy");
      const {
        EMPTY_HINT_ANGLES,
        ASSIST_POPUP_MESSAGES,
        pickEmptyHintAngles,
        pickEmptyPlaceholder,
        pickAssistMessage,
      } = copy;

      const negCount = pickEmptyHintAngles(-1, () => 0);
      const zeroCount = pickEmptyHintAngles(0, () => 0);
      const defCount = pickEmptyHintAngles(undefined, () => 0);
      const overCount = pickEmptyHintAngles(10, () => 0.999);
      const lowRand = pickEmptyHintAngles(3, () => -0.5);
      const exactOneRand = pickEmptyHintAngles(3, () => 1);
      const highRand = pickEmptyHintAngles(3, () => 1.5);
      let draws = 0;
      const drawChecked = pickEmptyHintAngles(3, () => {
        draws += 1;
        return 0.5;
      });

      const allOrder = ["mood", "scene", "sound", "memory"];
      const isOrderedSubset = (items: ReadonlyArray<{ id: string }>, len: number) => {
        const ids = items.map((x) => x.id);
        return (
          ids.length === len &&
          new Set(ids).size === len &&
          ids.every((id, i) => i === 0 || allOrder.indexOf(ids[i - 1]) < allOrder.indexOf(id))
        );
      };

      const anglesDataValid =
        EMPTY_HINT_ANGLES.map((a) => a.id).join(",") === "mood,scene,sound,memory" &&
        EMPTY_HINT_ANGLES.every(
          (a) =>
            a.label.length > 0 && a.examples.length >= 2 && a.examples.every((ex) => ex.length > 0),
        );

      const phNull = pickEmptyPlaceholder(null, undefined, () => 0);
      const phMoodLow = pickEmptyPlaceholder("mood", undefined, () => 0);
      const phMoodBoundOne = pickEmptyPlaceholder("mood", undefined, () => 1);
      const unknownAngle = "unknown";
      const phUnknownAngle = passesAsEmptyHintAngle(unknownAngle)
        ? pickEmptyPlaceholder(unknownAngle, undefined, () => 0)
        : null;
      const phScene1 = pickEmptyPlaceholder("scene", undefined, () => 0);
      const phScene2 = pickEmptyPlaceholder("scene", phScene1, () => 0);
      const phBoundsLow = pickEmptyPlaceholder("mood", undefined, () => -1);
      const phBoundsHigh = pickEmptyPlaceholder("mood", undefined, () => 2);

      // Single-item popup called twice -> always index 0, never skips or mutates state into undefined
      const single1 = pickAssistMessage("D_SOUND_ONLY", () => 0.5);
      const single2 = pickAssistMessage("D_SOUND_ONLY", () => 0.5);
      // 2-item popup E_DEEPEN_CONTEXT: calling twice returns opposite indices so module state is back to symmetric state
      const c1 = pickAssistMessage("E_DEEPEN_CONTEXT", () => 0);
      const c2 = pickAssistMessage("E_DEEPEN_CONTEXT", () => 0);
      // Verify upper loop boundary (i < candidates.length, not <=) on B_ABSTRACT
      const bHigh = pickAssistMessage("B_ABSTRACT", () => 0.99);
      // Verify clamping for out-of-range random values (>=1 and <0)
      const cHigh = pickAssistMessage("E_DEEPEN_EMOTION", () => 1);
      const cLow = pickAssistMessage("E_DEEPEN_EMOTION", () => -1);

      const allPopups: Array<AssistPopupId> = Object.keys(ASSIST_POPUP_MESSAGES).filter(
        (key): key is AssistPopupId => key in ASSIST_POPUP_MESSAGES,
      );
      const popupsDataValid =
        allPopups.length === 11 &&
        allPopups.every((id) => {
          const items = ASSIST_POPUP_MESSAGES[id];
          return (
            items.length >= 1 &&
            items.every(
              (item) =>
                typeof item.angle === "string" && item.angle.length > 0 && item.text.length > 0,
            )
          );
        });

      observe("copy", {
        ok:
          anglesDataValid &&
          popupsDataValid &&
          negCount.length === 0 &&
          zeroCount.length === 0 &&
          defCount.map((a) => a.id).join(",") === "scene,sound,memory" &&
          overCount.map((a) => a.id).join(",") === "mood,scene,sound,memory" &&
          lowRand.map((a) => a.id).join(",") === "scene,sound,memory" &&
          exactOneRand.map((a) => a.id).join(",") === "mood,scene,sound" &&
          isOrderedSubset(highRand, 3) &&
          drawChecked.length === 3 &&
          draws === 3 &&
          phNull === "例：なんか落ち着く、ずっと聴いていられる" &&
          phMoodLow === "例：なんか落ち着く、ずっと聴いていられる" &&
          phMoodBoundOne === "例：ちょっと疲れた日にちょうどいい" &&
          phUnknownAngle === "例：なんか落ち着く、ずっと聴いていられる" &&
          phScene1 === "例：深夜の帰り道に聴きたくなる" &&
          phScene2 === "例：雨の日の朝に合う" &&
          phBoundsLow === "例：なんか落ち着く、ずっと聴いていられる" &&
          phBoundsHigh === "例：ちょっと疲れた日にちょうどいい" &&
          single1.index === 0 &&
          single1.item === ASSIST_POPUP_MESSAGES.D_SOUND_ONLY[0] &&
          single2.index === 0 &&
          single2.item === ASSIST_POPUP_MESSAGES.D_SOUND_ONLY[0] &&
          c1.index !== c2.index &&
          c1.item.text !== c2.item.text &&
          bHigh.index >= 0 &&
          bHigh.index < ASSIST_POPUP_MESSAGES.B_ABSTRACT.length &&
          bHigh.item === ASSIST_POPUP_MESSAGES.B_ABSTRACT[bHigh.index] &&
          cHigh.index >= 0 &&
          cHigh.index < ASSIST_POPUP_MESSAGES.E_DEEPEN_EMOTION.length &&
          cHigh.item === ASSIST_POPUP_MESSAGES.E_DEEPEN_EMOTION[cHigh.index] &&
          cLow.index >= 0 &&
          cLow.index < ASSIST_POPUP_MESSAGES.E_DEEPEN_EMOTION.length &&
          cLow.item === ASSIST_POPUP_MESSAGES.E_DEEPEN_EMOTION[cLow.index],
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_COPY);
    }
    const obs = trace.find((o) => o.checkpoint === "copy")?.value;
    if (!obs) {
      return violation("copy", "missing copy observation", L_COPY);
    }
    return differs("copy", L_COPY, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "pickEmptyHintAngles(-1) returns 3 items instead of 0 due to slice(0, -1)",
      law: L_COPY,
      history: { enumerated: "anglesPlaceholdersAndMessages" },
      corrupt: () => [{ checkpoint: "copy", value: { ok: false } }],
    },
  ],
});

// =====================================================================
// Property 4: song trigger parsing & normalization
// =====================================================================

const TRIGGER_CASES = ["triggersBoundariesAndNormalization"] as const;

oracleProperty({
  id: "website/song-trigger-parsing",
  owns: ["src/chat/song-trigger.ts"],
  law: {
    statement: String.raw`parseSongTrigger accepts @ or / prefixes with query length <= 60, at most 4 whitespace separators (ASCII space, tab, fullwidth U+3000), and no \r or \n line breaks; normalizeSongTriggerDraft strips leading whitespace and collapses consecutive whitespace after trigger while leaving non-triggers and multi-line drafts intact.`,
    authority: AUTHORITY,
    limits: "Pure string boundary verification.",
  },
  histories: {
    enumerated: TRIGGER_CASES.map((id) => ({ id })),
    states: [...TRIGGER_CASES],
  },
  label: (h) => h.id,
  reached: (h) => [h.id],
  model: () => ({ ok: true }),
  driver: async (_h, observe) => {
    try {
      const { normalizeSongTriggerDraft, parseSongTrigger } = await import("./song-trigger");

      const pAt = parseSongTrigger("@YOASOBI");
      const pSlash = parseSongTrigger("/夜に駆ける");
      const pPlain = parseSongTrigger("YOASOBI");
      const pEmpty = parseSongTrigger("");

      // Exact length boundary (60 vs 61)
      const q60 = `@${"a".repeat(60)}`;
      const q61 = `@${"a".repeat(61)}`;

      // Line breaks (\n and \r)
      const hasLf = parseSongTrigger("@曲\n感想");
      const hasCr = parseSongTrigger("@曲\r感想");

      // Whitespace count boundary (4 vs 5 across ASCII, tab, U+3000)
      const fourSpaces = parseSongTrigger("@a b c d e");
      const fiveSpaces = parseSongTrigger("@a b c d e f");
      const fiveFullwidth = parseSongTrigger("@a\u{3000}b\u{3000}c\u{3000}d\u{3000}e\u{3000}f");
      const fiveTabs = parseSongTrigger("@a\tb\tc\td\te\tf");

      // Normalization
      const nPlain = normalizeSongTriggerDraft("いい曲  だった");
      const nLead = normalizeSongTriggerDraft("/\u{3000} \t夜に駆ける");
      const nCollapse = normalizeSongTriggerDraft("@夜に駆ける\u{3000} YOASOBI");
      const rawTooLong = `@${" ".repeat(5)}${"a".repeat(62)}`;
      const nTooLong = normalizeSongTriggerDraft(rawTooLong);
      const nMultiline = normalizeSongTriggerDraft("@  曲\r  感想");

      observe("trigger", {
        ok:
          pAt?.trigger === "@" &&
          pAt.query === "YOASOBI" &&
          pSlash?.trigger === "/" &&
          pSlash.query === "夜に駆ける" &&
          pPlain === null &&
          pEmpty === null &&
          parseSongTrigger(q60)?.query.length === 60 &&
          parseSongTrigger(q61) === null &&
          hasLf === null &&
          hasCr === null &&
          fourSpaces?.query === "a b c d e" &&
          fiveSpaces === null &&
          fiveFullwidth === null &&
          fiveTabs === null &&
          nPlain === "いい曲  だった" &&
          nLead === "/夜に駆ける" &&
          nCollapse === "@夜に駆ける\u{3000}YOASOBI" &&
          nTooLong === rawTooLong &&
          nMultiline === "@  曲\r  感想",
      });
    } catch (error) {
      observe("threw", String(error));
    }
  },
  check: (_h, trace: ReadonlyArray<Observation>, owed): Verdict => {
    const threw = trace.find((o) => o.checkpoint === "threw");
    if (threw) {
      return violation("threw", `unexpected throw: ${String(threw.value)}`, L_TRIG);
    }
    const obs = trace.find((o) => o.checkpoint === "trigger")?.value;
    if (!obs) {
      return violation("trigger", "missing trigger observation", L_TRIG);
    }
    return differs("trigger", L_TRIG, obs, owed) ?? pass;
  },
  calibrations: [
    {
      name: "parseSongTrigger fails to count fullwidth U+3000 spaces against the 4-space limit",
      law: L_TRIG,
      history: { enumerated: "triggersBoundariesAndNormalization" },
      corrupt: () => [{ checkpoint: "trigger", value: { ok: false } }],
    },
  ],
});
