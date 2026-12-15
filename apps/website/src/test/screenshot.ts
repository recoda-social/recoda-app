import { expect } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

/**
 * PR に貼るための画面のスクリーンショットを撮る（.github/workflows/screenshots.yml）。
 * 画像は、テストファイルの隣の __screenshots__ に `<name>.png` で保存される。
 * 撮る前に、フォントの読み込みを待ち、Vite のエラー画面が出ていないことを確かめる。
 * StyleX の開発モードでは CSS の生成に失敗してエラー画面が出ることがあり、そのまま撮ると壊れた画像になるため。
 */
export async function takeScreenshot(name: string): Promise<void> {
  await document.fonts.ready;
  expect(document.querySelector("vite-error-overlay")).toBeNull();
  await page.screenshot({ path: `__screenshots__/${name}.png` });
}
