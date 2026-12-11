import { useCallback } from "react";
import type { ReactNode } from "react";
import { useChat } from "./ChatContext";
import { DraftAssistContext } from "./DraftAssistContext";
import { useDraftAssistLifecycle } from "./use-draft-assist-lifecycle";
import {
  MAX_ASSIST_SHOWN,
  MIN_EVAL_TEXT_LENGTH,
  useDraftAssistPopup,
} from "./use-draft-assist-popup";
import { useDraftAssistRequest } from "./use-draft-assist-request";
import { useEmptyHints } from "./use-empty-hints";

export function DraftAssistProvider({ children }: { children: ReactNode }) {
  const { state: chatState, meta: chatMeta } = useChat();
  const { selectedSong, draft, menuOpen, lastSubmission } = chatState;

  const popup = useDraftAssistPopup();
  const { sessionRef } = popup;
  const getSessionId = useCallback(() => sessionRef.current.id, [sessionRef]);
  const emptyHints = useEmptyHints({ getSessionId, textareaRef: chatMeta.textareaRef });

  useDraftAssistLifecycle({
    popup,
    selectedSongId: selectedSong?.id ?? null,
    menuOpen,
    lastSubmission,
    resetEmptyHints: emptyHints.resetEmptyHints,
  });

  const requestAssist = useDraftAssistRequest({ popup, selectedSong, draft, menuOpen });

  const remainingCount = Math.max(0, MAX_ASSIST_SHOWN - popup.shownCount);
  const canRequestAssist =
    selectedSong !== null &&
    !menuOpen &&
    draft.trim().length > 0 &&
    remainingCount > 0 &&
    !popup.isLoading;

  // 書き出し直後（0〜5文字）の間も観点ヒントバーを残し、6文字以上でフェードアウトする。
  const showEmptyHints =
    selectedSong !== null && !menuOpen && draft.trim().length < MIN_EVAL_TEXT_LENGTH;

  return (
    <DraftAssistContext
      value={{
        state: {
          activePopup: popup.activePopup,
          visible: popup.visible,
          isLoading: popup.isLoading,
          remainingCount,
          canRequestAssist,
          visibleEmptyHintAngles: emptyHints.visibleAngles,
          selectedAngle: emptyHints.selectedAngle,
          placeholderText: emptyHints.placeholderText,
          showEmptyHints,
        },
        actions: {
          requestAssist,
          dismiss: popup.dismiss,
          selectEmptyHintAngle: emptyHints.selectEmptyHintAngle,
        },
        meta: {
          maxAssistCount: MAX_ASSIST_SHOWN,
        },
      }}
    >
      {children}
    </DraftAssistContext>
  );
}
