import "@fontsource/zen-kaku-gothic-new/500.css";
import { useEffect, useState } from "react";
import { staticFile, useDelayRender } from "remotion";
import { POST_TEXT } from "./typing";

export const REEL_TEXT =
  "仕事が長引いて日付が変わる頃、コンビニの袋を提げて歩く住宅街で聴くのが好き。ピアノの一音一音が遠くの灯りみたいに静かに落ちてきて、頭の中で散らかっていた考えが少しずつほどけていく。家の前まで着いてもすぐにはドアを開けず、曲が終わるまで夜風に当たっていたくなる。";

let bricolageReady: Promise<void> | null = null;
let allFontsReady: Promise<void> | null = null;

function ensureBricolageLoaded(): Promise<void> {
  if (bricolageReady) {
    return bricolageReady;
  }
  const face = new FontFace(
    "Bricolage Grotesque Variable",
    `url(${staticFile("fonts/bricolage-grotesque-latin-wght-normal.woff2")}) format("woff2")`,
    { weight: "200 800", style: "normal" },
  );
  bricolageReady = face
    .load()
    .then((loaded) => {
      document.fonts.add(loaded);
    })
    .catch((error: unknown) => {
      bricolageReady = null;
      throw error;
    });
  return bricolageReady;
}

function ensureAllFontsLoaded(): Promise<void> {
  if (allFontsReady) {
    return allFontsReady;
  }
  allFontsReady = Promise.all([
    ensureBricolageLoaded(),
    document.fonts.load('500 40px "Zen Kaku Gothic New"', REEL_TEXT + POST_TEXT),
  ])
    .then(() => undefined)
    .catch((error: unknown) => {
      allFontsReady = null;
      throw error;
    });
  return allFontsReady;
}

/**
 * ローンチ動画（RecodaLaunchVideo / RecodaLaunchVideoVertical）で使うロゴ用フォントを読み込む。
 * staticFile + FontFace で直接読み込むことで Studio のルーティングや HMR に左右されない。
 */
export function useLaunchFonts(): void {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("フォントの読み込み"));
  useEffect(() => {
    let active = true;
    ensureBricolageLoaded()
      .then(() => {
        if (active) {
          continueRender(handle);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          cancelRender(error);
        }
      });
    return () => {
      active = false;
      continueRender(handle);
    };
  }, [cancelRender, continueRender, handle]);
}

/**
 * RecodaIntro で使うフォント（Bricolage Grotesque + Zen Kaku Gothic New）を読み込み、
 * 読み込み終わるまで描画を待たせる。
 */
export function useFonts(): void {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("フォントの読み込み"));
  useEffect(() => {
    let active = true;
    ensureAllFontsLoaded()
      .then(() => {
        if (active) {
          continueRender(handle);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          cancelRender(error);
        }
      });
    return () => {
      active = false;
      continueRender(handle);
    };
  }, [cancelRender, continueRender, handle]);
}
