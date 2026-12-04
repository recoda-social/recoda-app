import { useLayoutEffect } from "react";

/**
 * チャット画面の表示中だけ、html・body・#app をビューポートに固定し、キーボードの開閉を setKeyboardOpen に伝える。
 * 画面を離れるときに、書き換えた style を元に戻す。
 */
export function useChatViewportLock(setKeyboardOpen: (open: boolean) => void) {
  // Gemini Web と同じく、キーボード出現時は iOS Safari ネイティブの挙動に任せて
  // JS でシェルの高さ・位置を書き換えない。キーボードが閉じた後にスクロールずれが
  // 残った場合だけ window.scrollTo(0, 0) で戻す。
  useLayoutEffect(() => {
    const html = document.documentElement;
    const { body } = document;
    const appRoot = document.getElementById("app");
    const prevHtml = {
      width: html.style.width,
      height: html.style.height,
      overflow: html.style.overflow,
      overscrollBehavior: html.style.overscrollBehavior,
      backgroundColor: html.style.backgroundColor,
    };
    const prevBody = {
      width: body.style.width,
      height: body.style.height,
      overflow: body.style.overflow,
      overscrollBehavior: body.style.overscrollBehavior,
      backgroundColor: body.style.backgroundColor,
    };
    const prevAppHeight = appRoot?.style.height ?? "";
    const prevAppBg = appRoot?.style.backgroundColor ?? "";

    const colorSchemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
    const syncBackground = () => {
      const bg = colorSchemeMedia.matches ? "#171717" : "#ffffff";
      html.style.backgroundColor = bg;
      body.style.backgroundColor = bg;
      if (appRoot) {
        appRoot.style.backgroundColor = bg;
      }
    };

    html.style.width = "100%";
    html.style.height = "100%";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.width = "100%";
    body.style.height = "100%";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    if (appRoot) {
      appRoot.style.height = "100%";
    }
    syncBackground();
    colorSchemeMedia.addEventListener("change", syncBackground);
    window.scrollTo(0, 0);

    const vv = window.visualViewport;
    let lastWidth = vv ? vv.width : window.innerWidth;
    let baseHeight = vv ? vv.height : window.innerHeight;

    const sync = () => {
      const currentWidth = vv ? vv.width : window.innerWidth;
      const currentHeight = vv ? vv.height : window.innerHeight;
      const hasInputFocus =
        document.activeElement instanceof HTMLTextAreaElement ||
        document.activeElement instanceof HTMLInputElement;

      if (Math.abs(currentWidth - lastWidth) > 20) {
        lastWidth = currentWidth;
        baseHeight = currentHeight;
      } else if (!hasInputFocus) {
        baseHeight = Math.max(baseHeight, currentHeight);
      }

      if (vv) {
        if (Math.abs(vv.scale - 1) > 0.01) {
          return;
        }
        const keyboardClosed = !(vv.height < html.clientHeight - 150);
        if (keyboardClosed && (window.scrollY > 0 || window.scrollX > 0)) {
          window.scrollTo(0, 0);
        }
        setKeyboardOpen(
          window.innerHeight - vv.height > 100 || (hasInputFocus && baseHeight - vv.height > 100),
        );
        return;
      }

      setKeyboardOpen(hasInputFocus && baseHeight - window.innerHeight > 100);
    };

    sync();

    if (vv) {
      vv.addEventListener("resize", sync);
    }
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", sync);

    return () => {
      colorSchemeMedia.removeEventListener("change", syncBackground);
      html.style.width = prevHtml.width;
      html.style.height = prevHtml.height;
      html.style.overflow = prevHtml.overflow;
      html.style.overscrollBehavior = prevHtml.overscrollBehavior;
      html.style.backgroundColor = prevHtml.backgroundColor;
      body.style.width = prevBody.width;
      body.style.height = prevBody.height;
      body.style.overflow = prevBody.overflow;
      body.style.overscrollBehavior = prevBody.overscrollBehavior;
      body.style.backgroundColor = prevBody.backgroundColor;
      if (appRoot) {
        appRoot.style.height = prevAppHeight;
        appRoot.style.backgroundColor = prevAppBg;
      }
      if (vv) {
        vv.removeEventListener("resize", sync);
      }
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", sync);
    };
  }, [setKeyboardOpen]);
}
