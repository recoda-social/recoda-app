import { defineConsts } from "@stylexjs/stylex";

// 文字の大きさと行の高さ。Apple の HIG の text style と同じ値にする。値は packages/tokens/src/index.ts の
// textStyle と同じにする（StyleX はパッケージをまたいだ値をビルド時に読めないため、ここにも書く）。
// 2 つが同じであることは typography.test.ts で確かめる。理由は docs/adr/0033-hig-text-styles.md に書いた。
//
// - fontSize と lineHeight は組で使う。textSize.body を使う枠には textLeading.body を使う。
// - HIG に無い大きさは使わない。

const LARGE_TITLE_SIZE = 34;
const LARGE_TITLE_LEADING = 41;
const TITLE1_SIZE = 28;
const TITLE1_LEADING = 34;
const TITLE2_SIZE = 22;
const TITLE2_LEADING = 28;
const TITLE3_SIZE = 20;
const TITLE3_LEADING = 25;
const HEADLINE_SIZE = 17;
const HEADLINE_LEADING = 22;
const BODY_SIZE = 17;
const BODY_LEADING = 22;
const CALLOUT_SIZE = 16;
const CALLOUT_LEADING = 21;
const SUBHEADLINE_SIZE = 15;
const SUBHEADLINE_LEADING = 20;
const FOOTNOTE_SIZE = 13;
const FOOTNOTE_LEADING = 18;
const CAPTION1_SIZE = 12;
const CAPTION1_LEADING = 16;
const CAPTION2_SIZE = 11;
const CAPTION2_LEADING = 13;

/** 文字の大きさ */
export const textSize = defineConsts({
  /** 画面の大見出し */
  largeTitle: `${LARGE_TITLE_SIZE}px`,
  /** 見出しの 1 段目 */
  title1: `${TITLE1_SIZE}px`,
  /** 見出しの 2 段目 */
  title2: `${TITLE2_SIZE}px`,
  /** 見出しの 3 段目 */
  title3: `${TITLE3_SIZE}px`,
  /** 強調する本文（太字で使う） */
  headline: `${HEADLINE_SIZE}px`,
  /** 本文 */
  body: `${BODY_SIZE}px`,
  /** 本文の補足。iOS Safari が入力欄を拡大しない最小の大きさ（16px）でもある */
  callout: `${CALLOUT_SIZE}px`,
  /** 小見出し、一覧の行の主な文字 */
  subheadline: `${SUBHEADLINE_SIZE}px`,
  /** 脚注、補足の説明、二次的なボタン */
  footnote: `${FOOTNOTE_SIZE}px`,
  /** 注釈、日付などのメタ情報 */
  caption1: `${CAPTION1_SIZE}px`,
  /** 最も小さい注釈。HIG が定める最小の大きさ */
  caption2: `${CAPTION2_SIZE}px`,
});

/** 行の高さ。同じ名前の textSize と組で使う。 */
export const textLeading = defineConsts({
  largeTitle: `${LARGE_TITLE_LEADING}px`,
  title1: `${TITLE1_LEADING}px`,
  title2: `${TITLE2_LEADING}px`,
  title3: `${TITLE3_LEADING}px`,
  headline: `${HEADLINE_LEADING}px`,
  body: `${BODY_LEADING}px`,
  callout: `${CALLOUT_LEADING}px`,
  subheadline: `${SUBHEADLINE_LEADING}px`,
  footnote: `${FOOTNOTE_LEADING}px`,
  caption1: `${CAPTION1_LEADING}px`,
  caption2: `${CAPTION2_LEADING}px`,
});
