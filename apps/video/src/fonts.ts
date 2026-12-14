import "@fontsource-variable/bricolage-grotesque/wght.css";
import "@fontsource/zen-kaku-gothic-new/500.css";
import { useEffect, useState } from "react";
import { useDelayRender } from "remotion";
import { POST_TEXT } from "./typing";

export const REEL_TEXT =
  "仕事が長引いて日付が変わる頃、コンビニの袋を提げて歩く住宅街で聴くのが好き。ピアノの一音一音が遠くの灯りみたいに静かに落ちてきて、頭の中で散らかっていた考えが少しずつほどけていく。家の前まで着いてもすぐにはドアを開けず、曲が終わるまで夜風に当たっていたくなる。";

/**
 * 動画で使うフォントを読み込み、読み込み終わるまで描画を待たせる。
 * 和文のフォントは unicode-range で分かれているので、使う文字を渡して必要な分だけ読み込む。
 * 待たせないと、最初のフレームだけ代わりのフォントで書き出される。
 */
export function useFonts(): void {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("フォントの読み込み"));
  useEffect(() => {
    Promise.all([
      document.fonts.load('700 100px "Bricolage Grotesque Variable"', "Recoda"),
      document.fonts.load('500 40px "Zen Kaku Gothic New"', REEL_TEXT + POST_TEXT),
    ])
      .then(() => continueRender(handle))
      .catch((error: unknown) => cancelRender(error));
  }, [cancelRender, continueRender, handle]);
}
