import { createTaggedError } from "errore";
import { DetailedError, hc, parseResponse } from "hono/client";
import type { ClientResponse } from "hono/client";
import type { AppType } from "api";
import {
  ACTING_PROFILE_HEADER,
  ACTING_PROFILE_REJECTED_HEADER,
  readActingProfile,
  writeActingProfile,
} from "#/lib/acting-profile";

const BUSY = "混雑しています。しばらく待ってから、もう一度試してください";

/**
 * 管理者が代理のプロフィールに切り替えていれば、そのプロフィールの公開 ID をヘッダーで送る。
 * API が切り替えを断ったら（プロフィールを消した、管理者でなくなったなど）、切り替えを解き、管理者本人に戻す。
 *
 * API の応答が JSON でない失敗（Cloudflare が返すエラーのページ。1 日の枠が尽きたときのエラー 1027 など）を、
 * 画面が扱える JSON の形 { error } に置き換える。SPA の画面は表示され続ける。
 */
export const fetchApi: typeof fetch = async (input, init) => {
  const actingProfile = readActingProfile();
  const headers = new Headers(init?.headers);
  if (actingProfile) {
    headers.set(ACTING_PROFILE_HEADER, actingProfile);
  }
  const res = await fetch(input, { ...init, headers });
  if (res.headers.has(ACTING_PROFILE_REJECTED_HEADER)) {
    writeActingProfile(null);
  }
  if (res.ok || res.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return res;
  }
  const status = res.status >= 400 && res.status <= 599 ? res.status : 502;
  return Response.json({ error: BUSY }, { status, statusText: res.statusText });
};

export const client = hc<AppType>("/", { fetch: fetchApi });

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

/** DetailedError の detail（{ data: 応答の本文 }）から、API が返した { error } の文言を取り出す。 */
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
export function readApi<Response extends ClientResponse<unknown>>(request: Promise<Response>) {
  return parseResponse(request).catch(toApiError);
}
