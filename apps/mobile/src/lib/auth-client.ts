import { expoClient } from "@better-auth/expo/client";
import type { Auth } from "api";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { createTaggedError } from "errore";
import { getItem, getItemAsync, setItem, setItemAsync } from "expo-secure-store";
import { API_BASE_URL, APP_SCHEME } from "./config.ts";
import { appFetch } from "./fetch.ts";
import { devWarn } from "./log.ts";
import { meStartupPrefetch } from "./startup-prefetch.ts";

class StartupPrefetchError extends createTaggedError({
  name: "StartupPrefetchError",
  message: "起動時の事前取得を登録できませんでした",
}) {}

/** 起動時の事前取得の登録は、保存した Cookie から決まる。失敗しても起動が遅くなるだけなので、記録して続ける。 */
async function syncStartupPrefetch() {
  const result = await authClient
    .getCookie()
    .then((cookie) => meStartupPrefetch.sync(cookie))
    .catch((error: unknown) => new StartupPrefetchError({ cause: error }));
  if (result instanceof Error) {
    devWarn(result);
  }
}

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  fetchOptions: { customFetchImpl: appFetch },
  plugins: [
    expoClient({
      scheme: APP_SCHEME,
      storagePrefix: "recoda",
      // ログイン、ログアウト、セッションの更新は、すべてこの書き込みを通る。
      storage: {
        getItem,
        getItemAsync,
        setItem: (key, value) => {
          setItem(key, value);
          void syncStartupPrefetch();
        },
        setItemAsync: async (key, value) => {
          await setItemAsync(key, value);
          void syncStartupPrefetch();
        },
      },
    }),
    inferAdditionalFields<Auth>(),
  ],
});

// 前の版でログインした端末は、Cookie の書き込みが起きるまで登録がないため、起動時にも合わせる。
void syncStartupPrefetch();
