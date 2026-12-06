import { useEffect } from "react";

/**
 * iOS Safari のステータスバーと下のツールバーの色を、画面の色に合わせる。
 * Safari は上下の端に接する要素の背景色を取って色を決めるが、取り直さないことがある。
 * そこで html と body の背景、theme-color を同じ色に書き換え、取り直す手がかりを増やす。
 */
export function useEdgeColor(color: string): void {
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.append(meta);
    }
    const prev = {
      html: html.style.backgroundColor,
      body: body.style.backgroundColor,
      meta: meta.content,
    };
    html.style.backgroundColor = color;
    body.style.backgroundColor = color;
    meta.content = color;
    return () => {
      html.style.backgroundColor = prev.html;
      body.style.backgroundColor = prev.body;
      if (created) {
        meta.remove();
      } else {
        meta.content = prev.meta;
      }
    };
  }, [color]);
}
