import type { CSSProperties } from "react";
import { staticFile } from "remotion";

/** ダーク UI のトークン。v4 準拠の深い黒・低コントラスト面で暗部の階調を揃える。 */
export const color = {
  bg: "#111113",
  surface: "#18181b",
  elevated: "#202024",
  hover: "#2a2a2f",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.16)",
  text: "#e4e4e7",
  muted: "#84848c",
  dim: "#52525a",
  primary: "#ededf0",
  primaryFg: "#111113",
  /** 送信ボタンのアクティブ色（v4 の藍色アクセントと同系統、面積 < 0.2%）。 */
  sendActive: "#4649b8",
  sendSent: "#2c2c32",
};

/** iOS の Safari で表示したときの文字。 */
export const uiFont =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans", "Hiragino Kaku Gothic ProN", sans-serif';

export const headingFont = '"Bricolage Grotesque Variable", "Zen Kaku Gothic New", sans-serif';
export const japaneseFont = '"Zen Kaku Gothic New", sans-serif';

/** 生成済みのオリジナルジャケットアート。 */
const ART = {
  coast: "streaming/art-05.jpg",
  forest: "streaming/art-09.jpg",
  pastel: "streaming/art-10.jpg",
  window: "streaming/art-03.jpg",
  room: "streaming/art-01.jpg",
  dusk: "streaming/art-07.jpg",
} as const;

export type ArtVariant = keyof typeof ART;

export function artStyle(variant: ArtVariant, size: number, radius: number): CSSProperties {
  return {
    position: "relative",
    flexShrink: 0,
    width: size,
    height: size,
    overflow: "hidden",
    backgroundColor: "#141416",
    backgroundImage: `url(${staticFile(ART[variant])})`,
    backgroundSize: "cover",
    backgroundPosition: "center",
    borderRadius: radius,
    boxShadow: "inset 0 0 0 1px rgba(255, 255, 255, 0.1)",
  };
}

export type Song = { title: string; artist: string; art: ArtVariant };

export const SONGS = {
  posted: { title: "lights", artist: "Tempalay", art: "coast" },
  lighthouse: { title: "Lighthouse", artist: "haruka nakamura", art: "forest" },
  mirror: { title: "ミラー", artist: "須田景凪", art: "window" },
  slowMotion: { title: "スローモーション", artist: "betcover!!", art: "pastel" },
  nour: { title: "Nour", artist: "EGO-WRAPPIN'", art: "room" },
} satisfies Record<string, Song>;
