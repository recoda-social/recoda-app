/**
 * モバイルで console を使ってよい唯一の場所（vite.config.ts の no-console の overrides）。
 * 画面に出さない失敗を、開発中だけ Metro のログに出す。
 */
export function devWarn(...args: Array<unknown>) {
  if (__DEV__) {
    console.warn(...args);
  }
}
