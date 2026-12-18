import type { RefObject } from "react";
import type { ListeningLogView } from "#/lib/listening-logs";
import type { AppleSong } from "#/lib/musickit";
import { createCompoundContext } from "compound";

export type ComposerMode = "review" | "log";

type ListeningLogState = {
  composerMode: ComposerMode;
  todayKey: string;
  selectedDate: string;
  visibleYear: number;
  visibleMonthIndex: number;
  calendarExpanded: boolean;
  shelfExpanded: boolean;
  logsByDate: Map<string, Array<ListeningLogView>>;
  selectedEntries: Array<ListeningLogView>;
  /** 選んだ日の曲の、試聴に使うカタログの曲。Apple Music の曲 ID で引く */
  catalogSongs: Map<string, AppleSong>;
  isLoading: boolean;
  /** 読み込みか保存の失敗。API が返した失敗の文言は message に入っている。 */
  error: Error | null;
  searchQuery: string;
  searchResults: Array<AppleSong>;
  searchLoading: boolean;
  isSaving: boolean;
};

type ListeningLogActions = {
  setComposerMode: (mode: ComposerMode) => void;
  selectDate: (dateKey: string) => void;
  shiftWeek: (deltaWeeks: number) => void;
  shiftMonth: (deltaMonths: number) => void;
  setCalendarExpanded: (expanded: boolean) => void;
  setShelfExpanded: (expanded: boolean) => void;
  toggleShelfExpanded: () => void;
  setSearchQuery: (query: string) => void;
  addSong: (song: AppleSong) => void;
  removeLog: (logId: string) => void;
  writeReviewForLog: (log: ListeningLogView) => void;
  registerInput: (el: HTMLInputElement | null) => void;
};

type ListeningLogMeta = {
  inputRef: RefObject<HTMLInputElement | null>;
};

export type ListeningLogContextValue = {
  state: ListeningLogState;
  actions: ListeningLogActions;
  meta: ListeningLogMeta;
};

export const [ListeningLogContext, useListeningLog] =
  createCompoundContext<ListeningLogContextValue>(
    "useListeningLog は ListeningLogProvider の中で使う",
  );
