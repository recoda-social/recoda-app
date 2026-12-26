import { Image } from "expo-image";

/** Apple Music のアートワークの URL のひな形（{w}x{h}）に大きさを入れる。 */
export function reelArtworkUrl(template: string, px: number): string {
  const size = String(px);
  return template.replaceAll("{w}", size).replaceAll("{h}", size);
}

/** リールのジャケットの大きさ（px）。チャットのジャケットとリールで同じ画像を使い、読み込みを 1 回にする。 */
export const REEL_ARTWORK_PX = 400;

/** リールを開く動きの最中に読み込ませないよう、ジャケットを先に読み込んでおく。 */
export function preloadReelArtworks(templates: ReadonlyArray<string>) {
  void Image.prefetch(templates.map((template) => reelArtworkUrl(template, REEL_ARTWORK_PX)));
}
