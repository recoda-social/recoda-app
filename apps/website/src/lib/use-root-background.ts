import { useLayoutEffect } from "react";

/**
 * html / body / #app の背景をアプリの背景色に揃える。
 * viewport-fit=cover の iOS Safari ではノッチ裏とオーバースクロール部分に
 * html の背景が見えるため、トップバーと同じ色にしておく。
 */
export function useRootBackground() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const appRoot = document.getElementById("app");
    const prev = [
      html.style.backgroundColor,
      body.style.backgroundColor,
      appRoot?.style.backgroundColor ?? "",
    ];
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const sync = () => {
      const bg = media.matches ? "#171717" : "#ffffff";
      html.style.backgroundColor = bg;
      body.style.backgroundColor = bg;
      if (appRoot) {
        appRoot.style.backgroundColor = bg;
      }
    };

    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
      html.style.backgroundColor = prev[0];
      body.style.backgroundColor = prev[1];
      if (appRoot) {
        appRoot.style.backgroundColor = prev[2];
      }
    };
  }, []);
}
