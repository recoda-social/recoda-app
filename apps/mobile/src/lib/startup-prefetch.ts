import type { AppType } from "api";
import { hc } from "hono/client";
import {
  clearPrefetchCache,
  prefetchOnAppStart,
  removeFromAutoPrefetch,
} from "react-native-nitro-fetch";
import { API_BASE_URL } from "./config.ts";

// 次の起動で、JS より先にネイティブ側が /me を取得しておく。
// 起動直後は /me の応答を待つ間スプラッシュが消えないため、この通信だけを対象にする。

const PREFETCH_KEY = "recoda-me";
/** ネイティブ側の取得から、JS が最初に /me を読むまでに許す時間。 */
const MAX_AGE_MS = 15_000;

const meUrl = hc<AppType>(API_BASE_URL).api.me.$url().href;

export const meStartupPrefetch = {
  /** /me のリクエストに足すと、起動時に取得した結果を受け取れる。 */
  headers: { prefetchKey: PREFETCH_KEY },
  init: { prefetchCacheTtlMs: MAX_AGE_MS },

  /** 起動時の結果は 1 回だけ使う。nitro fetch は読んでも結果を残すため、読んだら解放する。 */
  release() {
    clearPrefetchCache();
  },

  /**
   * 次の起動の登録を、保存してあるログインの Cookie に合わせる。
   * Cookie は端末に保存される（nitro fetch が暗号化する。Keychain が使えないときは平文になる）。
   */
  async sync(cookie: string) {
    if (cookie === "") {
      await removeFromAutoPrefetch(PREFETCH_KEY);
      return;
    }
    await prefetchOnAppStart(meUrl, {
      prefetchKey: PREFETCH_KEY,
      headers: { cookie },
      credentials: "omit",
    });
  },
};
