/**
 * 余白・間隔・角丸のトークン。値は 4px のグリッドに乗せる。2 は小さな部品の中の微調整だけに使う。
 *
 * - 原始の段（space・radius）は値そのものを名前にし、部品のコードからは直接使わず、下の役割のトークンを使う。
 *   役割に当てはまらない、部品の中の寸法（ボタンの左右の余白など）だけ原始の段を使う。
 * - 役割のトークン（inset・gap・corner）は、広い画面（regular）と幅 540px 以下（compact）の値の組を持つ。
 * - 角丸は「内側の角丸 = 外側の角丸 − 間の余白」で入れ子を同心にする。corner の入れ子の値は、この式で inset から導く。
 *
 * website は apps/website/src/design/layout.stylex.ts に同じ値を書く（StyleX はパッケージをまたいだ値を
 * ビルド時に読めないため）。2 つが同じであることは apps/website/src/design/layout.test.ts で確かめる。
 * 理由は docs/adr/0031-layout-tokens.md に書いた。
 */

export type Responsive = {
  readonly regular: number;
  readonly compact: number;
};

function fixed(value: number): Responsive {
  return { regular: value, compact: value };
}

function concentric(inner: Responsive, padding: Responsive): Responsive {
  return { regular: inner.regular + padding.regular, compact: inner.compact + padding.compact };
}

export const space = {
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
} satisfies Record<string, number>;

export const radius = {
  none: 0,
  r4: 4,
  r8: 8,
  r12: 12,
  r16: 16,
  r20: 20,
  r24: 24,
  full: 9999,
} satisfies Record<string, number>;

/** 枠から中身までの余白。上下左右で同じ値を使う。 */
export const inset = {
  /** ジャケット写真と枠のすき間（添付のチップ、履歴の行） */
  tight: fixed(4),
  /** 一覧の行、メニューの項目、曲の行 */
  snug: fixed(8),
  /** ポップオーバー、トースト、吹き出し、バナー、入力欄の枠 */
  compact: { regular: 12, compact: 8 },
  /** カード、パネル */
  card: { regular: 16, compact: 12 },
  /** ダイアログ、ボトムシート */
  dialog: { regular: 20, compact: 16 },
  /** プロフィールの見出しなど、画面の主役になる枠 */
  hero: { regular: 24, compact: 16 },
  /** 画面の端から中身まで（ページ、上部のバー、入力欄の台、トーストの置き場） */
  page: { regular: 20, compact: 16 },
} satisfies Record<string, Responsive>;

/** 並んだ要素どうしの間隔。グループの中は小さく、グループの間は大きくする。 */
export const gap = {
  /** アイコンと短いラベル、行の中の 2 行の文字 */
  tight: fixed(4),
  /** 横に並ぶ部品（ボタン、チップ、ジャケットと文字） */
  inline: fixed(8),
  /** 縦に積む、同じグループの要素 */
  stack: fixed(12),
  /** グループとグループ */
  group: { regular: 16, compact: 12 },
  /** 画面の中の区切り */
  section: { regular: 24, compact: 16 },
} satisfies Record<string, Responsive>;

const art = fixed(8);
const control = fixed(12);
const attachment = concentric(art, inset.tight);
const row = concentric(art, inset.snug);

/** 角丸。入れ子になるものは、内側の角丸と余白から導く。 */
export const corner = {
  /** 22px 以下の小さなジャケット・タイル */
  artSmall: fixed(4),
  /** 32〜56px のジャケット写真 */
  art,
  /** 高さ 28px 以下のボタン・入力欄 */
  controlSmall: fixed(8),
  /** 高さ 32〜48px のボタン・入力欄、文字だけのメニュー項目 */
  control,
  /** ジャケット写真を inset.tight で囲む枠（添付のチップ、履歴の行） */
  attachment,
  /** ジャケット写真を inset.snug で囲む行 */
  row,
  /** 文字だけの項目（corner.control）を inset.tight で囲むメニュー */
  menu: concentric(control, inset.tight),
  /** 曲の行（corner.row）を inset.snug で囲むポップオーバー */
  popover: concentric(row, inset.snug),
  /** 添付のチップ（corner.attachment）を inset.compact で囲む入力欄の枠 */
  composer: concentric(attachment, inset.compact),
  card: fixed(16),
  dialog: fixed(20),
  full: fixed(9999),
} satisfies Record<string, Responsive>;
