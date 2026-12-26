import type { PostView } from "./types.ts";

export type SongSearchTrigger = "@" | "/";

const LEADING_SPACES = /^[ \t\u{3000}]+/u;
const SPACE_RUNS = /([ \t\u{3000}])[ \t\u{3000}]+/gu;
const TRIGGER_SPACE = /[ \t\u{3000}]/gu;
const LINE_BREAK = /[\r\n]/;
const MAX_TRIGGER_QUERY_LENGTH = 60;
const MAX_TRIGGER_SPACES = 4;

function normalizeSongQuery(query: string): string {
  return query.replace(LEADING_SPACES, "").replaceAll(SPACE_RUNS, "$1");
}

/** @ または / で始まる下書きが曲検索の条件を満たすなら、トリガー種別と検索クエリを返す。 */
export function parseSongTrigger(
  value: string,
): { trigger: SongSearchTrigger; query: string } | null {
  const first = value[0];
  if (first !== "@" && first !== "/") {
    return null;
  }
  const query = value.slice(1);
  if (LINE_BREAK.test(query) || query.length > MAX_TRIGGER_QUERY_LENGTH) {
    return null;
  }
  const spaces = query.match(TRIGGER_SPACE)?.length ?? 0;
  if (spaces > MAX_TRIGGER_SPACES) {
    return null;
  }
  return { trigger: first, query };
}

/** 下書きが曲検索（@ か / で始まる）なら、検索の文字列を normalizeSongQuery で整える。 */
export function normalizeSongTriggerDraft(value: string): string {
  const normalized = `${value.slice(0, 1)}${normalizeSongQuery(value.slice(1))}`;
  return parseSongTrigger(normalized) ? normalized : value;
}

export type PostDateGroup = {
  dateKey: string;
  label: string;
  posts: Array<PostView>;
};

function toLocalDateKey(date: Date) {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateLabel(date: Date, now: Date) {
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = (todayUtc - targetUtc) / 86_400_000;

  if (diffDays === 0) {
    return "今日";
  }
  if (diffDays === 1) {
    return "昨日";
  }

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export function groupPostsByDate(
  posts: ReadonlyArray<PostView>,
  now = new Date(),
): Array<PostDateGroup> {
  const groups: Array<PostDateGroup> = [];
  const byKey = new Map<string, PostDateGroup>();

  for (const post of posts) {
    const parsed = new Date(post.createdAt);
    const valid = !Number.isNaN(parsed.getTime());
    const dateKey = valid ? toLocalDateKey(parsed) : "unknown";
    let group = byKey.get(dateKey);

    if (!group) {
      group = {
        dateKey,
        label: valid ? formatDateLabel(parsed, now) : "日付不明",
        posts: [],
      };
      byKey.set(dateKey, group);
      groups.push(group);
    }
    group.posts.push(post);
  }

  return groups;
}

export type AssistPopupId =
  | "B_ABSTRACT"
  | "C_CRITIQUE"
  | "D_EMOTION_ONLY"
  | "D_CONTEXT_ONLY"
  | "D_SOUND_ONLY"
  | "D_MEMORY_ONLY"
  | "E_DEEPEN_GENERAL"
  | "E_DEEPEN_CONTEXT"
  | "E_DEEPEN_SOUND"
  | "E_DEEPEN_MEMORY"
  | "E_DEEPEN_EMOTION";

export type EmptyHintAngle = "mood" | "scene" | "sound" | "memory";

export type MessageAngle =
  | "zoom_in"
  | "sensory"
  | "contrast"
  | "reframe_self"
  | "role_or_who"
  | "widen_dimension"
  | "reflective_why";

export type AssistMessageItem = {
  angle: MessageAngle;
  text: string;
};

export interface EmptyHintAngleItem {
  id: EmptyHintAngle;
  label: string;
  examples: ReadonlyArray<string>;
}

export const EMPTY_HINT_ANGLES: ReadonlyArray<EmptyHintAngleItem> = [
  {
    id: "mood",
    label: "今の気分",
    examples: ["例：なんか落ち着く、ずっと聴いていられる", "例：ちょっと疲れた日にちょうどいい"],
  },
  {
    id: "scene",
    label: "時間・場所",
    examples: ["例：深夜の帰り道に聴きたくなる", "例：雨の日の朝に合う"],
  },
  {
    id: "sound",
    label: "耳に残った音",
    examples: ["例：イントロのギターが好き", "例：サビの歌詞でちょっと泣きそうになった"],
  },
  {
    id: "memory",
    label: "思い出したこと",
    examples: ["例：学生の頃の夏を思い出した", "例：昔よく歩いていた道を思い出す"],
  },
];

export const ASSIST_POPUP_MESSAGES: Record<
  AssistPopupId,
  readonly [AssistMessageItem, ...ReadonlyArray<AssistMessageItem>]
> = {
  B_ABSTRACT: [
    { angle: "zoom_in", text: "特にどの瞬間（イントロ、歌詞、声など）でそう感じましたか？" },
    { angle: "sensory", text: "その気持ちを、少しだけ景色や温度に言い換えると？" },
    { angle: "contrast", text: "聴き終わったあと、気分はどう変わりましたか？" },
  ],
  C_CRITIQUE: [
    { angle: "reframe_self", text: "あなた自身の生活や記憶と重なる部分はありましたか？" },
    { angle: "reframe_self", text: "この曲を、どんな気分の日の自分に聴かせたいですか？" },
    { angle: "role_or_who", text: "誰かに渡すとしたら、どんな一言を添えますか？" },
  ],
  D_EMOTION_ONLY: [
    { angle: "widen_dimension", text: "どんな場所や時間帯に聴くと、一番しっくりきそうですか？" },
  ],
  D_CONTEXT_ONLY: [
    { angle: "widen_dimension", text: "そのとき、曲のどの音や言葉が耳に残りましたか？" },
  ],
  D_SOUND_ONLY: [{ angle: "widen_dimension", text: "そこを聴いて、どんな気持ちになりましたか？" }],
  D_MEMORY_ONLY: [
    { angle: "contrast", text: "今あらためて聴くと、当時と違う感じ方はありますか？" },
  ],
  E_DEEPEN_GENERAL: [
    { angle: "zoom_in", text: "そのときの景色や、特に耳に残った音をひとつ足すなら？" },
    { angle: "role_or_who", text: "同じような気分の誰かに渡すとしたら、どんな一言を添えますか？" },
    {
      angle: "reflective_why",
      text: "今の自分の状況や最近の出来事と、どこか重なる部分がありましたか？",
    },
  ],
  E_DEEPEN_CONTEXT: [
    { angle: "zoom_in", text: "どんな雰囲気の帰り道や時間帯でしたか？" },
    { angle: "zoom_in", text: "そのとき、目の前にはどんな景色がありましたか？" },
  ],
  E_DEEPEN_SOUND: [
    {
      angle: "zoom_in",
      text: "特にどの瞬間（イントロ、サビ、歌い出しなど）が引っかかりましたか？",
    },
    { angle: "sensory", text: "その音や声は、どんな感触・温度に近いですか？" },
  ],
  E_DEEPEN_MEMORY: [
    { angle: "zoom_in", text: "いつの頃の、どんな場面が浮かびましたか？" },
    { angle: "contrast", text: "今あらためて聴くと、当時と違う感じ方はありますか？" },
    { angle: "role_or_who", text: "その記憶の中で、誰かの顔や言葉は浮かびましたか？" },
  ],
  E_DEEPEN_EMOTION: [
    { angle: "sensory", text: "その気持ちを、身体の感覚や温度にたとえると？" },
    { angle: "contrast", text: "聴く前と聴いたあとで、気分はどう変わりましたか？" },
    { angle: "role_or_who", text: "この曲は、その気持ちにどう寄り添ってくれましたか？" },
    {
      angle: "reflective_why",
      text: "今の自分の状況や気分と、どこか重なる部分がありましたか？",
    },
  ],
};

const ALL_EMPTY_EXAMPLES = EMPTY_HINT_ANGLES.flatMap((item) => item.examples);
const VISIBLE_EMPTY_HINT_COUNT = 3;

function randomIndex(length: number, random: () => number): number {
  return Math.min(length - 1, Math.max(0, Math.floor(random() * length)));
}

export function pickEmptyHintAngles(
  count: number = VISIBLE_EMPTY_HINT_COUNT,
  random: () => number = Math.random,
): ReadonlyArray<EmptyHintAngleItem> {
  const limit = Math.max(0, Math.floor(count));
  const indices = EMPTY_HINT_ANGLES.map((_, index) => index);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, random);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const chosen = new Set(indices.slice(0, limit));
  return EMPTY_HINT_ANGLES.filter((_, index) => chosen.has(index));
}

const lastPickedIndex = new Map<AssistPopupId, number>();

export function pickEmptyPlaceholder(
  angle: EmptyHintAngle | null,
  currentPlaceholder?: string,
  random: () => number = Math.random,
): string {
  const pool =
    angle === null
      ? ALL_EMPTY_EXAMPLES
      : (EMPTY_HINT_ANGLES.find((item) => item.id === angle)?.examples ?? ALL_EMPTY_EXAMPLES);

  const candidates = pool.filter((example) => example !== currentPlaceholder);
  return candidates[randomIndex(candidates.length, random)] ?? "";
}

export type PickedAssistMessage = {
  item: AssistMessageItem;
  index: number;
};

export function pickAssistMessage(
  popupId: AssistPopupId,
  random: () => number = Math.random,
): PickedAssistMessage {
  const candidates = ASSIST_POPUP_MESSAGES[popupId];
  if (candidates.length === 1) {
    return { item: candidates[0], index: 0 };
  }

  const prev = lastPickedIndex.get(popupId);
  const availableIndices: Array<number> = [];
  for (let i = 0; i < candidates.length; i++) {
    if (i !== prev) {
      availableIndices.push(i);
    }
  }
  const chosen = availableIndices[randomIndex(availableIndices.length, random)];
  lastPickedIndex.set(popupId, chosen);
  return { item: candidates[chosen], index: chosen };
}

export type CalendarCell = {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  weekday: number;
};

export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;

function formatDateKey(year: number, monthIndex: number, day: number): string {
  const y = String(year).padStart(4, "0");
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayDateKey(now = new Date()): string {
  return formatDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

function toPositiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function parseDateKey(dateKey: string, fallbackYear = new Date().getFullYear()) {
  const [y, m, d] = dateKey.split("-");
  return {
    year: toPositiveInt(y, fallbackYear),
    monthIndex: toPositiveInt(m, 1) - 1,
    day: toPositiveInt(d, 1),
  };
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const next = new Date(year, monthIndex, day + deltaDays);
  return formatDateKey(next.getFullYear(), next.getMonth(), next.getDate());
}

export function formatJapaneseDate(dateKey: string): string {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const date = new Date(year, monthIndex, day);
  const weekday = WEEKDAY_LABELS[date.getDay()] ?? "";
  return `${date.getMonth() + 1}月${date.getDate()}日（${weekday}）`;
}

export function formatMonthHeading(year: number, monthIndex: number): string {
  return `${year}年${monthIndex + 1}月`;
}

export function buildMonthGrid(
  year: number,
  monthIndex: number,
  todayKey: string,
): Array<CalendarCell> {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const prevMonthDays = new Date(year, monthIndex, 0).getDate();
  const cells: Array<CalendarCell> = [];

  for (let i = startWeekday - 1; i >= 0; i -= 1) {
    const day = prevMonthDays - i;
    const prevDate = new Date(year, monthIndex - 1, day);
    const dateKey = formatDateKey(prevDate.getFullYear(), prevDate.getMonth(), day);
    cells.push({
      dateKey,
      day,
      inCurrentMonth: false,
      isToday: dateKey === todayKey,
      weekday: prevDate.getDay(),
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, monthIndex, day);
    const dateKey = formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
    cells.push({
      dateKey,
      day: date.getDate(),
      inCurrentMonth: true,
      isToday: dateKey === todayKey,
      weekday: date.getDay(),
    });
  }

  const remaining = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= remaining; day += 1) {
    const nextDate = new Date(year, monthIndex + 1, day);
    const dateKey = formatDateKey(nextDate.getFullYear(), nextDate.getMonth(), day);
    cells.push({
      dateKey,
      day,
      inCurrentMonth: false,
      isToday: dateKey === todayKey,
      weekday: nextDate.getDay(),
    });
  }

  return cells;
}

export function getWeekContaining(dateKey: string, todayKey: string): Array<CalendarCell> {
  const { year, monthIndex, day } = parseDateKey(dateKey);
  const anchor = new Date(year, monthIndex, day);
  const start = new Date(anchor);
  start.setDate(anchor.getDate() - anchor.getDay());

  const cells: Array<CalendarCell> = [];
  for (let i = 0; i < 7; i += 1) {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    const key = formatDateKey(cur.getFullYear(), cur.getMonth(), cur.getDate());
    cells.push({
      dateKey: key,
      day: cur.getDate(),
      inCurrentMonth: cur.getMonth() === anchor.getMonth(),
      isToday: key === todayKey,
      weekday: cur.getDay(),
    });
  }
  return cells;
}

export function getQueryRangeForMonth(year: number, monthIndex: number) {
  const cells = buildMonthGrid(year, monthIndex, "");
  const from = cells[0].dateKey;
  return { from, to: cells.at(-1)?.dateKey ?? from };
}
