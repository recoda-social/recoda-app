import { createTaggedError } from "errore";
import { DetailedError, hc, parseResponse } from "hono/client";
import type { ClientResponse } from "hono/client";
import type { AppType } from "api";

const BUSY = "混雑しています。しばらく待ってから、もう一度試してください";

export type ApiClientOptions = {
  /** API のベース URL（Web なら "/"、モバイルなら "https://app.recoda-social.workers.dev" など）。 */
  baseUrl: string;
  /** 通信に使う fetch 実装（Web なら標準 fetch、モバイルなら nitro-fetch など）。 */
  fetch?: typeof fetch;
  /** リクエストごとに追加するヘッダー（認証 Cookie や代理プロフィールなど）。 */
  getHeaders?: () =>
    | Record<string, string | undefined>
    | Promise<Record<string, string | undefined>>;
  /** レスポンスヘッダーを検査するフック（代理プロフィール拒否の検知など）。 */
  onResponse?: (response: Response) => void;
};

export function createApiFetch(options: ApiClientOptions): typeof fetch {
  return async (input, init) => {
    const baseFetch = options.fetch ?? globalThis.fetch;
    const headers = new Headers(init?.headers);
    const extra = await options.getHeaders?.();
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        if (value !== undefined) {
          headers.set(key, value);
        }
      }
    }
    const res = await baseFetch(input, { ...init, headers });
    options.onResponse?.(res);
    if (res.ok || res.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return res;
    }
    const status = res.status >= 400 && res.status <= 599 ? res.status : 502;
    return new Response(JSON.stringify({ error: BUSY }), {
      status,
      statusText: res.statusText,
      headers: { "content-type": "application/json" },
    });
  };
}

export function createApiClient(options: ApiClientOptions) {
  return hc<AppType>(options.baseUrl, { fetch: createApiFetch(options) });
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** 通信できなかったか、応答を読めなかった失敗。 */
export class ApiNetworkError extends createTaggedError({
  name: "ApiNetworkError",
  message: "サーバーと通信できませんでした。通信環境を確かめて、もう一度試してください",
}) {}

/** API が失敗の応答を返した。メッセージは API が返した { error } の文言を使う。 */
export class ApiResponseError extends createTaggedError({
  name: "ApiResponseError",
  message: "$reason",
}) {}

const FALLBACK_REASON = "処理に失敗しました";

function reasonOf(detail: unknown) {
  if (typeof detail !== "object" || detail === null || !("data" in detail)) {
    return FALLBACK_REASON;
  }
  const { data } = detail;
  if (typeof data !== "object" || data === null || !("error" in data)) {
    return FALLBACK_REASON;
  }
  return typeof data.error === "string" && data.error.trim() !== "" ? data.error : FALLBACK_REASON;
}

function toApiError(error: unknown) {
  if (error instanceof DetailedError) {
    const detail: unknown = error.detail;
    return new ApiResponseError({
      reason: reasonOf(detail),
      cause: error,
    });
  }
  return new ApiNetworkError({ cause: error });
}

/**
 * hono client の呼び出しを待ち、成功の応答の本文か Error を返す。本文のない成功（204）は undefined になる。
 * hono の parseResponse が投げる例外を、errore の Error の値に変える。
 */
export function readApi<TResponse extends ClientResponse<unknown>>(request: Promise<TResponse>) {
  return parseResponse(request).catch(toApiError);
}
