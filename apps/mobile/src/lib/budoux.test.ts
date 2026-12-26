import { describe, expect, it } from "vite-plus/test";
import { keepPhrases } from "./budoux.ts";

const WJ = "\u2060";

describe("keepPhrases", () => {
  it("文節の中の文字の間にだけ WORD JOINER を挟む", () => {
    const result = keepPhrases("今日は天気です。");
    expect(result.split(WJ).join("")).toBe("今日は天気です。");
    // BudouX は「今日は」「天気です。」に分ける。境界の「は」と「天」の間には挟まない。
    expect(result).toBe(["今", "日", "は"].join(WJ) + ["天", "気", "で", "す", "。"].join(WJ));
  });

  it("空白の前後と、絵文字の修飾子の前には挟まない", () => {
    expect(keepPhrases("good 👍🏻")).toBe(["g", "o", "o", "d"].join(WJ) + " 👍🏻");
  });

  it("空の文字列はそのまま返す", () => {
    expect(keepPhrases("")).toBe("");
  });
});
