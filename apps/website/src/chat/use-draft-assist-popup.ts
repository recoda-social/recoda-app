import { useCallback, useRef, useState } from "react";
import type { RefObject } from "react";
import { sendDraftAssistEvent } from "#/lib/draft-assist";
import type { AssistPopupId, MessageAngle } from "#/lib/draft-assist";
import { pickAssistMessage } from "./draft-assist-copy";
import type { ActiveAssistPopup } from "./DraftAssistContext";

export const MAX_ASSIST_SHOWN = 2;
export const MIN_EVAL_TEXT_LENGTH = 6;

interface SessionState {
  id: string;
  shownCount: number;
  shownPopupIds: Set<AssistPopupId>;
  lastShownPopupId: AssistPopupId | null;
  lastMessageAngle: MessageAngle | null;
  charCountAtLastShown: number | null;
  submitted: boolean;
  abandonedLogged: boolean;
}

function createSession(): SessionState {
  return {
    id: crypto.randomUUID(),
    shownCount: 0,
    shownPopupIds: new Set(),
    lastShownPopupId: null,
    lastMessageAngle: null,
    charCountAtLastShown: null,
    submitted: false,
    abandonedLogged: false,
  };
}

export interface DraftAssistPopupController {
  activePopup: ActiveAssistPopup | null;
  visible: boolean;
  isLoading: boolean;
  shownCount: number;
  getSession: () => SessionState;
  abortRef: RefObject<AbortController | null>;
  setIsLoading: (isLoading: boolean) => void;
  abortInFlight: () => void;
  hideImmediately: () => void;
  resetSession: () => void;
  flushAbandonedIfNeeded: (keepalive: boolean) => void;
  showPopup: (popupId: AssistPopupId, charCountAtShown: number, modelVersion?: string) => void;
  dismiss: (method: "button" | "swipe") => void;
}

// 投稿セッションと、アシストのポップアップの表示・読み込み中の状態を持つ。計測イベントの送信もここで行う。
export function useDraftAssistPopup(): DraftAssistPopupController {
  const [activePopup, setActivePopup] = useState<ActiveAssistPopup | null>(null);
  const [visible, setVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [shownCount, setShownCount] = useState(0);

  const sessionRef = useRef<SessionState | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const getSession = useCallback((): SessionState => {
    if (sessionRef.current === null) {
      sessionRef.current = createSession();
    }
    return sessionRef.current;
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const hideImmediately = useCallback(() => {
    setVisible(false);
    setActivePopup(null);
  }, []);

  const resetSession = useCallback(() => {
    sessionRef.current = createSession();
    setShownCount(0);
  }, []);

  const flushAbandonedIfNeeded = useCallback((keepalive: boolean) => {
    const session = sessionRef.current;
    if (
      !session ||
      session.submitted ||
      session.abandonedLogged ||
      session.shownCount === 0 ||
      !session.lastShownPopupId ||
      !session.lastMessageAngle
    ) {
      return;
    }
    session.abandonedLogged = true;
    sendDraftAssistEvent(
      {
        event: "draft_abandoned",
        draftSessionId: session.id,
        lastShownPopupId: session.lastShownPopupId,
        lastMessageAngle: session.lastMessageAngle,
        shownCount: session.shownCount,
        shownPopupIds: Array.from(session.shownPopupIds),
      },
      { keepalive },
    );
  }, []);

  const showPopup = useCallback(
    (popupId: AssistPopupId, charCountAtShown: number, modelVersion?: string) => {
      const session = getSession();
      if (session.shownCount >= MAX_ASSIST_SHOWN) {
        return;
      }

      const picked = pickAssistMessage(popupId);
      session.shownCount += 1;
      session.shownPopupIds.add(popupId);
      session.lastShownPopupId = popupId;
      session.lastMessageAngle = picked.item.angle;
      session.charCountAtLastShown = charCountAtShown;
      setShownCount(session.shownCount);

      // 既にポップアップが出ている場合も、2回目の結果でそのまま置き換える。
      setActivePopup({
        id: popupId,
        messageIndex: picked.index,
        item: picked.item,
      });
      setVisible(true);

      sendDraftAssistEvent({
        event: "assist_shown",
        draftSessionId: session.id,
        popupId,
        messageIndex: picked.index,
        messageAngle: picked.item.angle,
        charCountAtShown,
        modelVersion,
      });
    },
    [getSession],
  );

  const dismiss = useCallback(
    (method: "button" | "swipe") => {
      if (activePopup) {
        sendDraftAssistEvent({
          event: "assist_dismissed",
          draftSessionId: getSession().id,
          popupId: activePopup.id,
          messageAngle: activePopup.item.angle,
          method,
        });
      }
      hideImmediately();
    },
    [activePopup, getSession, hideImmediately],
  );

  return {
    activePopup,
    visible,
    isLoading,
    shownCount,
    getSession,
    abortRef,
    setIsLoading,
    abortInFlight,
    hideImmediately,
    resetSession,
    flushAbandonedIfNeeded,
    showPopup,
    dismiss,
  };
}
