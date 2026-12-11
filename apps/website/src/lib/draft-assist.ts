import { tryFn } from "errore";
import type { InferRequestType, InferResponseType } from "hono/client";
import { client, readApi } from "#/lib/api";

export type AssistPopupId =
  | "B_ABSTRACT"
  | "C_CRITIQUE"
  | "D_EMOTION_ONLY"
  | "D_CONTEXT_ONLY"
  | "D_SOUND_ONLY"
  | "D_MEMORY_ONLY"
  | "E_DEEPEN_GENERAL"
  | "E_DEEPEN_CONTEXT"
  | "E_DEEPEN_SOUND"
  | "E_DEEPEN_MEMORY"
  | "E_DEEPEN_EMOTION";

export type EmptyHintAngle = "mood" | "scene" | "sound" | "memory";

export type MessageAngle =
  | "zoom_in"
  | "sensory"
  | "contrast"
  | "role_or_who"
  | "reflective_why"
  | "reframe_self"
  | "widen_dimension";

export interface AssistMessageItem {
  angle: MessageAngle;
  text: string;
}

export type DraftAssistRequest = InferRequestType<
  (typeof client.api)["draft-assist"]["$post"]
>["json"];

export type DraftAssistResponse = InferResponseType<
  (typeof client.api)["draft-assist"]["$post"],
  200
>;

export type DraftAssistBehaviorEvent = InferRequestType<
  (typeof client.api)["draft-assist"]["events"]["$post"]
>["json"];

export async function requestDraftAssist(
  input: DraftAssistRequest,
  signal?: AbortSignal,
): Promise<DraftAssistResponse | null> {
  // 下書きの手伝いは補助の機能なので、失敗（中断を含む）は null にして、画面には出さない。
  const body = await readApi(
    client.api["draft-assist"].$post({ json: input }, { init: { signal } }),
  );
  return body instanceof Error ? null : body;
}

export function sendDraftAssistEvent(
  event: DraftAssistBehaviorEvent,
  options?: { keepalive?: boolean },
): void {
  const payload = JSON.stringify(event);
  if (options?.keepalive && typeof navigator !== "undefined" && navigator.sendBeacon) {
    const blob = new Blob([payload], { type: "application/json" });
    const sent = tryFn(() => navigator.sendBeacon("/api/draft-assist/events", blob));
    if (!(sent instanceof Error) && sent) {
      return;
    }
  }
  const res = tryFn(() =>
    fetch("/api/draft-assist/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: options?.keepalive,
    }),
  );
  if (!(res instanceof Error)) {
    void res.catch(() => {});
  }
}
