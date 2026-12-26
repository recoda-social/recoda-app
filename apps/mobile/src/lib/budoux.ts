import { loadDefaultJapaneseParser } from "budoux";

const parser = loadDefaultJapaneseParser();

// 前後での改行を禁じる、幅のない文字。
const WORD_JOINER = "\u2060";

// 文字、数字、約物。結合文字、異体字セレクター、ZWJ、絵文字の肌色の修飾子などは含まない。
// これらの前に WORD JOINER を挟むと、ひとつの文字として表示される並びが崩れるためである。
const JOINABLE = /^[\p{L}\p{N}\p{P}]$/u;

function joinPhrase(phrase: string): string {
  const chars = Array.from(phrase);
  return chars
    .map((char, index) => {
      const prev = chars[index - 1];
      return prev !== undefined && JOINABLE.test(prev) && JOINABLE.test(char)
        ? WORD_JOINER + char
        : char;
    })
    .join("");
}

/**
 * 日本語の文章を、BudouX が見つけた文節の境界でだけ改行されるようにする。
 * React Native の Text には word-break: keep-all も <wbr> もないため、web の BudouxText と同じ方式は使えない。
 * 代わりに文節の中の文字の間に WORD JOINER を挟んで改行を禁じ、文節の境界は既定どおり改行できるままにする。
 * 1 つの文節が行の幅より長いときは、OS が文節の途中で折り返す。
 */
export function keepPhrases(text: string): string {
  return parser.parse(text).map(joinPhrase).join("");
}
