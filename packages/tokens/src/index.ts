import type { FavoriteColor } from "db/constants";

export { corner, gap, inset, radius, space } from "./layout.ts";
export type { Responsive } from "./layout.ts";

export type ColorPalette = {
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly hover: string;
  readonly highlight: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly text: string;
  readonly muted: string;
  readonly primary: string;
  readonly primaryFg: string;
  readonly danger: string;
  readonly shadow: string;
};

export const lightColors: ColorPalette = {
  bg: "#ffffff",
  surface: "#f7f7f8",
  surfaceElevated: "#ffffff",
  hover: "#ececef",
  highlight: "#f0f0f3",
  border: "#e2e2e6",
  borderStrong: "#c9c9d0",
  text: "#171717",
  muted: "#595962",
  primary: "#171717",
  primaryFg: "#ffffff",
  danger: "#c62828",
  shadow: "0 8px 30px rgba(0, 0, 0, 0.08)",
};

export const darkColors: ColorPalette = {
  bg: "#171717",
  surface: "#212121",
  surfaceElevated: "#2a2a2a",
  hover: "#343434",
  highlight: "#353538",
  border: "#363636",
  borderStrong: "#4a4a4a",
  text: "#f2f2f2",
  muted: "#a3a3ab",
  primary: "#f4f4f5",
  primaryFg: "#171717",
  danger: "#f87171",
  shadow: "0 12px 36px rgba(0, 0, 0, 0.45)",
};

export const landingColors = {
  ink: "#171b26",
  muted: "#596070",
  line: "rgba(23, 27, 38, 0.09)",
  paper: "#fffdf8",
  paperSoft: "#f8f4eb",
  violet: "#a9a4ff",
  violetSoft: "#ded9ff",
  rose: "#f4a5b7",
  sun: "#ffd589",
} as const;

/** 文字の大きさと行の高さの組。単位は pt（website では px）。 */
export type TextStyle = {
  readonly fontSize: number;
  readonly lineHeight: number;
};

/**
 * Apple の Human Interface Guidelines の text style（iOS の既定の文字サイズ「大」）と同じ値。
 * 部品は値ではなく役割を選ぶ。HIG に無い大きさは使わない。
 * website は apps/website/src/design/typography.stylex.ts に同じ値を書き、typography.test.ts で確かめる。
 * 理由は docs/adr/0033-hig-text-styles.md に書いた。
 */
export const textStyle = {
  /** 画面の大見出し */
  largeTitle: { fontSize: 34, lineHeight: 41 },
  /** 見出しの 1 段目 */
  title1: { fontSize: 28, lineHeight: 34 },
  /** 見出しの 2 段目 */
  title2: { fontSize: 22, lineHeight: 28 },
  /** 見出しの 3 段目 */
  title3: { fontSize: 20, lineHeight: 25 },
  /** 強調する本文（太字で使う） */
  headline: { fontSize: 17, lineHeight: 22 },
  /** 本文 */
  body: { fontSize: 17, lineHeight: 22 },
  /** 本文の補足。iOS Safari が入力欄を拡大しない最小の大きさ（16px）でもある */
  callout: { fontSize: 16, lineHeight: 21 },
  /** 小見出し、一覧の行の主な文字 */
  subheadline: { fontSize: 15, lineHeight: 20 },
  /** 脚注、補足の説明、二次的なボタン */
  footnote: { fontSize: 13, lineHeight: 18 },
  /** 注釈、日付などのメタ情報 */
  caption1: { fontSize: 12, lineHeight: 16 },
  /** 最も小さい注釈。HIG が定める最小の大きさ */
  caption2: { fontSize: 11, lineHeight: 13 },
} satisfies Record<string, TextStyle>;

export const typography = {
  fontFamily: {
    heading: "BricolageGrotesque",
    body: "Figtree",
    japanese: "ZenKakuGothicNew",
    mono: "GeistMono",
  },
  text: textStyle,
};

export const motionCurves = {
  easeOut: [0.23, 1, 0.32, 1] as const,
  easeInOut: [0.77, 0, 0.175, 1] as const,
  easeDrawer: [0.32, 0.72, 0, 1] as const,
  easeOutBack: [0.34, 1.56, 0.64, 1] as const,
} as const;

export const FAVORITE_COLOR_META: Record<FavoriteColor, { label: string; swatch: string }> = {
  red: { label: "赤", swatch: "#dc2626" },
  orange: { label: "オレンジ", swatch: "#ea580c" },
  amber: { label: "アンバー", swatch: "#d97706" },
  lime: { label: "ライム", swatch: "#65a30d" },
  green: { label: "緑", swatch: "#16a34a" },
  teal: { label: "ティール", swatch: "#0d9488" },
  sky: { label: "スカイ", swatch: "#0284c7" },
  blue: { label: "青", swatch: "#2563eb" },
  violet: { label: "バイオレット", swatch: "#7c3aed" },
  pink: { label: "ピンク", swatch: "#db2777" },
  brown: { label: "ブラウン", swatch: "#92400e" },
  gray: { label: "グレー", swatch: "#52525b" },
};

export type FavoriteAccentColors = {
  readonly backgroundColor: string;
  readonly borderColor: string;
};

export const favoriteAccentLight: Record<FavoriteColor, FavoriteAccentColors> = {
  red: { backgroundColor: "#fef2f2", borderColor: "#fecaca" },
  orange: { backgroundColor: "#fff7ed", borderColor: "#fed7aa" },
  amber: { backgroundColor: "#fffbeb", borderColor: "#fde68a" },
  lime: { backgroundColor: "#f7fee7", borderColor: "#d9f99d" },
  green: { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0" },
  teal: { backgroundColor: "#f0fdfa", borderColor: "#99f6e4" },
  sky: { backgroundColor: "#f0f9ff", borderColor: "#bae6fd" },
  blue: { backgroundColor: "#eff6ff", borderColor: "#bfdbfe" },
  violet: { backgroundColor: "#f5f3ff", borderColor: "#ddd6fe" },
  pink: { backgroundColor: "#fdf2f8", borderColor: "#fbcfe8" },
  brown: { backgroundColor: "#faf5f0", borderColor: "#e7d3be" },
  gray: { backgroundColor: "#f4f4f5", borderColor: "#d4d4d8" },
};

export const favoriteAccentDark: Record<FavoriteColor, FavoriteAccentColors> = {
  red: { backgroundColor: "rgba(239, 68, 68, 0.14)", borderColor: "rgba(248, 113, 113, 0.35)" },
  orange: { backgroundColor: "rgba(249, 115, 22, 0.14)", borderColor: "rgba(251, 146, 60, 0.35)" },
  amber: { backgroundColor: "rgba(245, 158, 11, 0.14)", borderColor: "rgba(251, 191, 36, 0.35)" },
  lime: { backgroundColor: "rgba(132, 204, 22, 0.14)", borderColor: "rgba(163, 230, 53, 0.35)" },
  green: { backgroundColor: "rgba(34, 197, 94, 0.14)", borderColor: "rgba(74, 222, 128, 0.35)" },
  teal: { backgroundColor: "rgba(20, 184, 166, 0.14)", borderColor: "rgba(45, 212, 191, 0.35)" },
  sky: { backgroundColor: "rgba(14, 165, 233, 0.14)", borderColor: "rgba(56, 189, 248, 0.35)" },
  blue: { backgroundColor: "rgba(59, 130, 246, 0.14)", borderColor: "rgba(96, 165, 250, 0.35)" },
  violet: { backgroundColor: "rgba(139, 92, 246, 0.14)", borderColor: "rgba(167, 139, 250, 0.35)" },
  pink: { backgroundColor: "rgba(236, 72, 153, 0.14)", borderColor: "rgba(244, 114, 182, 0.35)" },
  brown: { backgroundColor: "rgba(180, 83, 9, 0.14)", borderColor: "rgba(217, 119, 6, 0.35)" },
  gray: { backgroundColor: "rgba(161, 161, 170, 0.14)", borderColor: "rgba(161, 161, 170, 0.35)" },
};
