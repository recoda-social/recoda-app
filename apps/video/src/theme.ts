import type { CSSProperties } from "react";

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

/** 夜の映画的なトーンに抑えたジャケットアート。彩度と明度を抑えて黒背景に馴染ませる。 */
const ART = {
  coast:
    "radial-gradient(circle at 74% 26%, rgba(196, 212, 224, 0.55) 0%, transparent 34%), linear-gradient(180deg, #2b3f4d 0%, #1d2d3a 52%, #111b24 100%)",
  forest:
    "radial-gradient(circle at 52% 30%, rgba(176, 188, 152, 0.42) 0%, transparent 42%), linear-gradient(155deg, #22352c 0%, #15231d 58%, #0c1411 100%)",
  pastel:
    "radial-gradient(circle at 30% 30%, rgba(170, 156, 206, 0.48) 0%, transparent 40%), radial-gradient(circle at 74% 68%, rgba(204, 158, 146, 0.36) 0%, transparent 42%), linear-gradient(140deg, #2c2638 0%, #1b1a24 100%)",
  window:
    "radial-gradient(circle at 36% 40%, rgba(214, 186, 162, 0.46) 0%, transparent 38%), linear-gradient(115deg, #3c2a30 0%, #261c22 54%, #151216 100%)",
  room: "radial-gradient(circle at 34% 68%, rgba(210, 214, 206, 0.35) 0%, transparent 42%), linear-gradient(100deg, #343836 0%, #232625 56%, #141616 100%)",
  dusk: "radial-gradient(circle at 24% 24%, rgba(214, 168, 118, 0.5) 0%, transparent 32%), linear-gradient(180deg, #28244a 0%, #44253b 48%, #131c2a 100%)",
};

export type ArtVariant = keyof typeof ART;

export function artStyle(variant: ArtVariant, size: number, radius: number): CSSProperties {
  return {
    position: "relative",
    flexShrink: 0,
    width: size,
    height: size,
    overflow: "hidden",
    backgroundColor: "#141416",
    backgroundImage: `linear-gradient(160deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 45%, rgba(0, 0, 0, 0.35) 100%), ${ART[variant]}`,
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
