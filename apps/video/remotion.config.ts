import { Config } from "@remotion/cli/config";

// 暗い面の階調が潰れないよう、画質を上げて書き出す（既定の CRF は 18）。
Config.setVideoImageFormat("png");
Config.setCrf(14);
Config.setPixelFormat("yuv420p");

// budoux の Node 側フォールバック（linkedom）が参照するオプショナル依存 canvas の警告を抑止する。
Config.overrideWebpackConfig((current) => {
  const existingFallback = current.resolve?.fallback;
  const fallbackRecord =
    existingFallback && !Array.isArray(existingFallback) ? existingFallback : {};
  return {
    ...current,
    resolve: {
      ...current.resolve,
      fallback: {
        ...fallbackRecord,
        canvas: false,
      },
    },
  };
});
