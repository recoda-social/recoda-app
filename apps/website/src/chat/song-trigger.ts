import type { SongSearchTrigger } from "./ChatContext";

const LEADING_SPACES = /^[ \t\u{3000}]+/u;
const SPACE_RUNS = /([ \t\u{3000}])[ \t\u{3000}]+/gu;
const TRIGGER_SPACE = /[ \t\u{3000}]/gu;
const LINE_BREAK = /[\r\n]/;
const MAX_TRIGGER_QUERY_LENGTH = 60;
const MAX_TRIGGER_SPACES = 4;

/**
 * 曲検索の文字列から、先頭の空白を取り除き、2文字以上続く空白を最初の1文字にまとめる。
 * 全角の空白（U+3000）とタブも空白として扱う。
 */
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
  // 改行を含むなど曲検索にならない下書きは、感想の本文なので手を加えない。
  return parseSongTrigger(normalized) ? normalized : value;
}
