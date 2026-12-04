import { useEffect, useRef } from "react";
import { sendDraftAssistEvent } from "#/lib/draft-assist";
import type { DraftAssistPopupController } from "./use-draft-assist-popup";

type LifecyclePopup = Pick<
  DraftAssistPopupController,
  "sessionRef" | "abortInFlight" | "hideImmediately" | "resetSession" | "flushAbandonedIfNeeded"
>;

// 投稿完了・曲の変更・ページ離脱・曲検索メニューの開閉に合わせて、投稿セッションとポップアップを片付ける。
export function useDraftAssistLifecycle({
  popup,
  selectedSongId,
  menuOpen,
  lastSubmission,
  resetEmptyHints,
}: {
  popup: LifecyclePopup;
  selectedSongId: string | null;
  menuOpen: boolean;
  lastSubmission: { id: string; length: number } | null;
  resetEmptyHints: () => void;
}) {
  const { sessionRef, abortInFlight, hideImmediately, resetSession, flushAbandonedIfNeeded } =
    popup;
  const lastSubmissionIdRef = useRef<string | null>(null);
  const prevSongIdRef = useRef<string | null>(null);

  // 投稿完了を検知して draft_submitted を記録する。
  useEffect(() => {
    if (!lastSubmission || lastSubmission.id === lastSubmissionIdRef.current) {
      return;
    }
    lastSubmissionIdRef.current = lastSubmission.id;

    const session = sessionRef.current;
    session.submitted = true;
    if (session.shownCount > 0) {
      sendDraftAssistEvent({
        event: "draft_submitted",
        draftSessionId: session.id,
        finalCharCount: lastSubmission.length,
        appendedAfterAssist:
          session.charCountAtLastShown !== null &&
          lastSubmission.length > session.charCountAtLastShown,
        shownCount: session.shownCount,
        shownPopupIds: Array.from(session.shownPopupIds),
      });
    }
    abortInFlight();
    hideImmediately();
  }, [abortInFlight, hideImmediately, lastSubmission, sessionRef]);

  // 曲の選択・変更・解除に合わせて投稿セッションと残り回数・白紙プレースホルダーを初期化する。
  useEffect(() => {
    if (selectedSongId === prevSongIdRef.current) {
      return;
    }

    if (prevSongIdRef.current !== null) {
      flushAbandonedIfNeeded(false);
    }

    prevSongIdRef.current = selectedSongId;
    abortInFlight();
    hideImmediately();
    resetSession();
    resetEmptyHints();
  }, [
    abortInFlight,
    flushAbandonedIfNeeded,
    hideImmediately,
    resetEmptyHints,
    resetSession,
    selectedSongId,
  ]);

  // ページ離脱・アンマウント時の draft_abandoned 記録。
  useEffect(() => {
    const handlePageHide = () => flushAbandonedIfNeeded(true);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      flushAbandonedIfNeeded(true);
      abortInFlight();
    };
  }, [abortInFlight, flushAbandonedIfNeeded]);

  // 曲検索メニューが開いたときはポップアップと重なるため隠す。入力再開では閉じず明示的に閉じられるまで残す。
  useEffect(() => {
    if (menuOpen) {
      queueMicrotask(() => {
        abortInFlight();
        hideImmediately();
      });
    }
  }, [abortInFlight, hideImmediately, menuOpen]);
}
