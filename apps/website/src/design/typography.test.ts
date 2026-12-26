import { readFileSync } from "node:fs";
import { textStyle } from "tokens";
import { describe, expect, it } from "vite-plus/test";

// typography.stylex.ts は StyleX のビルドで値が埋め込まれるので、値はソースの定数から読む。
const source = readFileSync(new URL("./typography.stylex.ts", import.meta.url), "utf8");

function constant(name: string): number {
  const match = new RegExp(`const ${name} = (\\d+);`).exec(source);
  if (!match) {
    return Number.NaN;
  }
  return Number(match[1]);
}

describe("typography.stylex.ts", () => {
  it("packages/tokens の textStyle と同じ値を持つ", () => {
    expect([constant("LARGE_TITLE_SIZE"), constant("LARGE_TITLE_LEADING")]).toEqual([
      textStyle.largeTitle.fontSize,
      textStyle.largeTitle.lineHeight,
    ]);
    expect([constant("TITLE1_SIZE"), constant("TITLE1_LEADING")]).toEqual([
      textStyle.title1.fontSize,
      textStyle.title1.lineHeight,
    ]);
    expect([constant("TITLE2_SIZE"), constant("TITLE2_LEADING")]).toEqual([
      textStyle.title2.fontSize,
      textStyle.title2.lineHeight,
    ]);
    expect([constant("TITLE3_SIZE"), constant("TITLE3_LEADING")]).toEqual([
      textStyle.title3.fontSize,
      textStyle.title3.lineHeight,
    ]);
    expect([constant("HEADLINE_SIZE"), constant("HEADLINE_LEADING")]).toEqual([
      textStyle.headline.fontSize,
      textStyle.headline.lineHeight,
    ]);
    expect([constant("BODY_SIZE"), constant("BODY_LEADING")]).toEqual([
      textStyle.body.fontSize,
      textStyle.body.lineHeight,
    ]);
    expect([constant("CALLOUT_SIZE"), constant("CALLOUT_LEADING")]).toEqual([
      textStyle.callout.fontSize,
      textStyle.callout.lineHeight,
    ]);
    expect([constant("SUBHEADLINE_SIZE"), constant("SUBHEADLINE_LEADING")]).toEqual([
      textStyle.subheadline.fontSize,
      textStyle.subheadline.lineHeight,
    ]);
    expect([constant("FOOTNOTE_SIZE"), constant("FOOTNOTE_LEADING")]).toEqual([
      textStyle.footnote.fontSize,
      textStyle.footnote.lineHeight,
    ]);
    expect([constant("CAPTION1_SIZE"), constant("CAPTION1_LEADING")]).toEqual([
      textStyle.caption1.fontSize,
      textStyle.caption1.lineHeight,
    ]);
    expect([constant("CAPTION2_SIZE"), constant("CAPTION2_LEADING")]).toEqual([
      textStyle.caption2.fontSize,
      textStyle.caption2.lineHeight,
    ]);
  });
});
