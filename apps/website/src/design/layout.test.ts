import { readFileSync } from "node:fs";
import { corner, gap, inset } from "tokens";
import { describe, expect, it } from "vite-plus/test";

// layout.stylex.ts は StyleX のビルドで変数に置き換わるので、値はソースの定数から読む。
const source = readFileSync(new URL("./layout.stylex.ts", import.meta.url), "utf8");

function constant(name: string): number {
  const match = new RegExp(`const ${name} = ([^;]+);`).exec(source);
  if (!match) {
    return Number.NaN;
  }
  return match[1]
    .split("+")
    .map((part) => part.trim())
    .reduce((sum, part) => sum + (/^\d+$/.test(part) ? Number(part) : constant(part)), 0);
}

describe("layout.stylex.ts", () => {
  it("packages/tokens の inset と同じ値を持つ", () => {
    expect(constant("INSET_TIGHT")).toBe(inset.tight.regular);
    expect(constant("INSET_SNUG")).toBe(inset.snug.regular);
    expect([constant("INSET_COMPACT"), constant("INSET_COMPACT_C")]).toEqual([
      inset.compact.regular,
      inset.compact.compact,
    ]);
    expect([constant("INSET_CARD"), constant("INSET_CARD_C")]).toEqual([
      inset.card.regular,
      inset.card.compact,
    ]);
    expect([constant("INSET_DIALOG"), constant("INSET_DIALOG_C")]).toEqual([
      inset.dialog.regular,
      inset.dialog.compact,
    ]);
    expect([constant("INSET_HERO"), constant("INSET_HERO_C")]).toEqual([
      inset.hero.regular,
      inset.hero.compact,
    ]);
    expect([constant("INSET_PAGE"), constant("INSET_PAGE_C")]).toEqual([
      inset.page.regular,
      inset.page.compact,
    ]);
  });

  it("packages/tokens の gap と同じ値を持つ", () => {
    expect(constant("GAP_TIGHT")).toBe(gap.tight.regular);
    expect(constant("GAP_INLINE")).toBe(gap.inline.regular);
    expect(constant("GAP_STACK")).toBe(gap.stack.regular);
    expect([constant("GAP_GROUP"), constant("GAP_GROUP_C")]).toEqual([
      gap.group.regular,
      gap.group.compact,
    ]);
    expect([constant("GAP_SECTION"), constant("GAP_SECTION_C")]).toEqual([
      gap.section.regular,
      gap.section.compact,
    ]);
  });

  it("packages/tokens の corner と同じ値を持つ", () => {
    expect(constant("CORNER_ART_SMALL")).toBe(corner.artSmall.regular);
    expect(constant("CORNER_ART")).toBe(corner.art.regular);
    expect(constant("CORNER_CONTROL_SMALL")).toBe(corner.controlSmall.regular);
    expect(constant("CORNER_CONTROL")).toBe(corner.control.regular);
    expect(constant("CORNER_CARD")).toBe(corner.card.regular);
    expect(constant("CORNER_DIALOG")).toBe(corner.dialog.regular);
    expect(constant("CORNER_ATTACHMENT")).toBe(corner.attachment.regular);
    expect(constant("CORNER_ROW")).toBe(corner.row.regular);
  });
});
