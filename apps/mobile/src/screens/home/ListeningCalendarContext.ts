import type { AppleSong, ListeningLogView } from "app-core";
import type { CalendarCell } from "app-core/chat";
import { createCompoundContext } from "compound";

type ListeningCalendarContextState = {
  selectedDate: string;
  todayKey: string;
  visibleYear: number;
  visibleMonthIndex: number;
  expanded: boolean;
  weekCells: ReadonlyArray<CalendarCell>;
  monthWeeks: ReadonlyArray<ReadonlyArray<CalendarCell>>;
  logsByDate: ReadonlyMap<string, ReadonlyArray<ListeningLogView>>;
  selectedLogs: ReadonlyArray<ListeningLogView>;
  isRecording: boolean;
  actionError: string | null;
  activeLog: ListeningLogView | null;
};

type ListeningCalendarContextActions = {
  selectDate: (dateKey: string) => void;
  prevPeriod: () => void;
  nextPeriod: () => void;
  toggleExpanded: () => void;
  openLogSheet: (log: ListeningLogView) => void;
  closeLogSheet: () => void;
  writeReviewForActiveLog: () => void;
  removeActiveLog: () => void;
  recordSong: (song: AppleSong) => Promise<boolean>;
};

export type ListeningCalendarContextValue = {
  state: ListeningCalendarContextState;
  actions: ListeningCalendarContextActions;
  meta: Record<string, never>;
};

export const [ListeningCalendarContext, useListeningCalendarContext] =
  createCompoundContext<ListeningCalendarContextValue>(
    "ListeningCalendar のパーツは ListeningCalendarProvider の中で使ってください",
  );
