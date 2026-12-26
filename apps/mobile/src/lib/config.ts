const DEFAULT_API_HOST = "app.recoda-social.workers.dev";

const envApiHost = process.env.EXPO_PUBLIC_API_HOST;
const envApiUrl = process.env.EXPO_PUBLIC_API_URL;

// API と web は同じオリジンで配信するため、共有 URL や Origin ヘッダーにもこの値を使う。
export const API_BASE_URL = envApiUrl ?? `https://${envApiHost ?? DEFAULT_API_HOST}`;
export const APP_SCHEME = "recoda";
