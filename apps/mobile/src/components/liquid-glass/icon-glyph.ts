import type { GlassIconButtonProps } from "./GlassButton.types.ts";

type GlyphSize = NonNullable<GlassIconButtonProps["size"]>;

type Glyph = {
  /** 記号の大きさ（pt） */
  readonly size: number;
  /** 記号を置く正方形の一辺（pt）。記号ごとの幅の違いで丸枠の大きさが変わらないよう、ここに固定する。 */
  readonly box: number;
};

/**
 * 丸いアイコンボタンの記号の大きさ。本文と同じ 17pt のままだと、記号が丸枠の約半分を占め、
 * 枠との余白が狭く見える。記号を丸枠の約 4 割にし、丸枠の大きさは記号の枠（box）で保つ。
 */
const GLYPHS: Record<GlyphSize, Glyph> = {
  small: { size: 13, box: 18 },
  regular: { size: 15, box: 22 },
  large: { size: 17, box: 26 },
};

export function iconGlyph(size: GlyphSize = "regular"): Glyph {
  return GLYPHS[size];
}
