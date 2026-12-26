import { ApiResponseError, createApiClient, readApi } from "app-core/api";
import { authClient } from "./auth-client.ts";
import { API_BASE_URL } from "./config.ts";
import { appFetch } from "./fetch.ts";

export { ApiResponseError, readApi };

/** 認証は Cookie ヘッダーで渡すため、OS の Cookie の保存領域は使わない。 */
const apiFetch: typeof fetch = (input, init) => appFetch(input, { ...init, credentials: "omit" });

export const client = createApiClient({
  baseUrl: API_BASE_URL,
  fetch: apiFetch,
  getHeaders: async () => {
    const cookie = await authClient.getCookie();
    return cookie ? { cookie } : {};
  },
});
