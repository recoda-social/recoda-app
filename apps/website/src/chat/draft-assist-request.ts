import { requestDraftAssist } from "#/lib/draft-assist";
import type { AssistPopupId } from "#/lib/draft-assist";
import { MAX_ASSIST_SHOWN, MIN_EVAL_TEXT_LENGTH } from "./use-draft-assist-popup";
import type { DraftAssistPopupController } from "./use-draft-assist-popup";

type RequestPopup = Pick<
  DraftAssistPopupController,
  "isLoading" | "getSession" | "abortRef" | "setIsLoading" | "abortInFlight" | "showPopup"
>;

// 下書きを API に送ってアシストを頼み、返ってきた結果でポップアップを出す。
export function requestDraftAssistPopup({
  popup,
  selectedSong,
  draft,
  menuOpen,
}: {
  popup: RequestPopup;
  selectedSong: { attributes: { name: string; artistName: string } } | null;
  draft: string;
  menuOpen: boolean;
}): void {
  const { isLoading, getSession, abortRef, setIsLoading, abortInFlight, showPopup } = popup;

  if (!selectedSong || menuOpen || isLoading) {
    return;
  }
  const session = getSession();
  if (session.shownCount >= MAX_ASSIST_SHOWN) {
    return;
  }

  const trimmed = draft.trim();
  if (!trimmed) {
    return;
  }

  const trackTitle = `${selectedSong.attributes.name} - ${selectedSong.attributes.artistName}`;
  const targetSessionId = session.id;
  const trimmedLength = trimmed.length;

  abortInFlight();
  const controller = new AbortController();
  abortRef.current = controller;
  setIsLoading(true);

  void requestDraftAssist(
    {
      draftSessionId: targetSessionId,
      trackTitle,
      draftText: trimmed,
    },
    controller.signal,
  ).then((res) => {
    if (controller.signal.aborted) {
      return;
    }
    if (abortRef.current === controller) {
      abortRef.current = null;
    }
    setIsLoading(false);
    if (getSession().id !== targetSessionId) {
      return;
    }

    const fallbackId: AssistPopupId =
      trimmedLength < MIN_EVAL_TEXT_LENGTH ? "B_ABSTRACT" : "E_DEEPEN_GENERAL";
    showPopup(res?.popupId ?? fallbackId, trimmedLength, res?.modelVersion);
  });
}
