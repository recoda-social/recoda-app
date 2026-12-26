import { defineConsts, defineVars } from "@stylexjs/stylex";

// 余白・間隔・角丸のトークン。値と規則は packages/tokens/src/layout.ts と同じにする（StyleX はパッケージを
// またいだ値をビルド時に読めないため、ここにも書く）。2 つが同じであることは layout.test.ts で確かめる。
//
// - space・radius（defineConsts）は原始の段で、ビルド時に値がそのまま埋め込まれる。部品の中の寸法だけに使う。
// - inset・gap・corner（defineVars）は役割のトークンで、幅 540px 以下の値の切り替えを変数の側で持つ。
//   部品のスタイルに `{ default: …, [chatMedia.compact]: … }` を書かずに済み、createTheme で密度ごと差し替えられる。
// - corner の入れ子の値は「内側の角丸 + 間の余白」で導く。

const COMPACT = "@media (max-width: 540px)";

const INSET_TIGHT = 4;
const INSET_SNUG = 8;
const INSET_COMPACT = 12;
const INSET_COMPACT_C = 8;
const INSET_CARD = 16;
const INSET_CARD_C = 12;
const INSET_DIALOG = 20;
const INSET_DIALOG_C = 16;
const INSET_HERO = 24;
const INSET_HERO_C = 16;
const INSET_PAGE = 20;
const INSET_PAGE_C = 16;

const GAP_TIGHT = 4;
const GAP_INLINE = 8;
const GAP_STACK = 12;
const GAP_GROUP = 16;
const GAP_GROUP_C = 12;
const GAP_SECTION = 24;
const GAP_SECTION_C = 16;

const CORNER_ART_SMALL = 4;
const CORNER_ART = 8;
const CORNER_CONTROL_SMALL = 8;
const CORNER_CONTROL = 12;
const CORNER_CARD = 16;
const CORNER_DIALOG = 20;
const CORNER_ATTACHMENT = CORNER_ART + INSET_TIGHT;
const CORNER_ROW = CORNER_ART + INSET_SNUG;

export const space = defineConsts({
  px0: 0,
  px2: 2,
  px4: 4,
  px8: 8,
  px12: 12,
  px16: 16,
  px20: 20,
  px24: 24,
  px32: 32,
  px40: 40,
  px48: 48,
  px64: 64,
});

export const radius = defineConsts({
  none: 0,
  r4: 4,
  r8: 8,
  r12: 12,
  r16: 16,
  r20: 20,
  r24: 24,
  full: 9999,
});

/** 枠から中身までの余白。上下左右で同じ値を使う。 */
export const inset = defineVars({
  /** ジャケット写真と枠のすき間（添付のチップ、履歴の行） */
  tight: `${INSET_TIGHT}px`,
  /** 一覧の行、メニューの項目、曲の行 */
  snug: `${INSET_SNUG}px`,
  /** ポップオーバー、トースト、吹き出し、バナー、入力欄の枠 */
  compact: { default: `${INSET_COMPACT}px`, [COMPACT]: `${INSET_COMPACT_C}px` },
  /** カード、パネル */
  card: { default: `${INSET_CARD}px`, [COMPACT]: `${INSET_CARD_C}px` },
  /** ダイアログ、ボトムシート */
  dialog: { default: `${INSET_DIALOG}px`, [COMPACT]: `${INSET_DIALOG_C}px` },
  /** プロフィールの見出しなど、画面の主役になる枠 */
  hero: { default: `${INSET_HERO}px`, [COMPACT]: `${INSET_HERO_C}px` },
  /** 画面の端から中身まで（ページ、上部のバー、入力欄の台、トーストの置き場） */
  page: { default: `${INSET_PAGE}px`, [COMPACT]: `${INSET_PAGE_C}px` },
});

/** 並んだ要素どうしの間隔。グループの中は小さく、グループの間は大きくする。 */
export const gap = defineVars({
  /** アイコンと短いラベル、行の中の 2 行の文字 */
  tight: `${GAP_TIGHT}px`,
  /** 横に並ぶ部品（ボタン、チップ、ジャケットと文字） */
  inline: `${GAP_INLINE}px`,
  /** 縦に積む、同じグループの要素 */
  stack: `${GAP_STACK}px`,
  /** グループとグループ */
  group: { default: `${GAP_GROUP}px`, [COMPACT]: `${GAP_GROUP_C}px` },
  /** 画面の中の区切り */
  section: { default: `${GAP_SECTION}px`, [COMPACT]: `${GAP_SECTION_C}px` },
});

/** 角丸。入れ子になるものは、内側の角丸と余白から導く。 */
export const corner = defineVars({
  /** 22px 以下の小さなジャケット・タイル */
  artSmall: `${CORNER_ART_SMALL}px`,
  /** 32〜56px のジャケット写真 */
  art: `${CORNER_ART}px`,
  /** 高さ 28px 以下のボタン・入力欄 */
  controlSmall: `${CORNER_CONTROL_SMALL}px`,
  /** 高さ 32〜48px のボタン・入力欄、文字だけのメニュー項目 */
  control: `${CORNER_CONTROL}px`,
  /** ジャケット写真を inset.tight で囲む枠（添付のチップ、履歴の行） */
  attachment: `${CORNER_ATTACHMENT}px`,
  /** ジャケット写真を inset.snug で囲む行 */
  row: `${CORNER_ROW}px`,
  /** 文字だけの項目（corner.control）を inset.tight で囲むメニュー */
  menu: `${CORNER_CONTROL + INSET_TIGHT}px`,
  /** 曲の行（corner.row）を inset.snug で囲むポップオーバー */
  popover: `${CORNER_ROW + INSET_SNUG}px`,
  /** 添付のチップ（corner.attachment）を inset.compact で囲む入力欄の枠 */
  composer: {
    default: `${CORNER_ATTACHMENT + INSET_COMPACT}px`,
    [COMPACT]: `${CORNER_ATTACHMENT + INSET_COMPACT_C}px`,
  },
  card: `${CORNER_CARD}px`,
  dialog: `${CORNER_DIALOG}px`,
  full: "9999px",
});
