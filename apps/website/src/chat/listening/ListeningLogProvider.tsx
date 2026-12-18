import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ListeningLogView } from "#/lib/listening-logs";
import type { AppleSong } from "#/lib/musickit";
import { useChat } from "../ChatContext";
import { ListeningLogContext } from "./ListeningLogContext";
import type { ComposerMode } from "./ListeningLogContext";
import { useListeningCalendar } from "./use-listening-calendar";
import { useCatalogSongsForLogs } from "./use-catalog-songs-for-logs";
import { useListeningLogs } from "./use-listening-logs";
import { useSongSearch } from "./use-song-search";

export function ListeningLogProvider({ children }: { children: ReactNode }) {
  const chat = useChat();
  const [composerMode, setComposerMode] = useState<ComposerMode>("review");
  const calendar = useListeningCalendar();
  const logs = useListeningLogs({
    visibleYear: calendar.visibleYear,
    visibleMonthIndex: calendar.visibleMonthIndex,
    selectedDate: calendar.selectedDate,
  });
  const search = useSongSearch(composerMode === "log");
  const catalogSongs = useCatalogSongsForLogs(logs.selectedEntries);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const registerInput = useCallback((el: HTMLInputElement | null) => {
    inputRef.current = el;
  }, []);

  const { selectedDate } = calendar;
  const { addLog } = logs;
  const { setSearchQuery } = search;
  const addSong = useCallback(
    (song: AppleSong) => {
      const isrc = song.attributes.isrc;
      if (!isrc) {
        return;
      }
      setSearchQuery("");
      addLog({ songId: song.id, isrc, listenedOn: selectedDate });
    },
    [addLog, selectedDate, setSearchQuery],
  );

  const writeReviewForLog = useCallback(
    (log: ListeningLogView) => {
      const appleSong: AppleSong = {
        id: log.song.appleSongId,
        attributes: {
          name: log.song.title ?? "（曲名なし）",
          artistName: log.song.artistName ?? "",
          albumName: log.song.albumName ?? undefined,
          artwork: log.song.artworkUrl ? { url: log.song.artworkUrl } : undefined,
          durationInMillis: log.song.durationMs ?? undefined,
          isrc: log.song.isrc,
          url: log.song.url ?? undefined,
        },
      };
      setComposerMode("review");
      chat.actions.selectSong(appleSong);
    },
    [chat.actions],
  );

  return (
    <ListeningLogContext
      value={{
        state: {
          composerMode,
          todayKey: calendar.todayKey,
          selectedDate,
          visibleYear: calendar.visibleYear,
          visibleMonthIndex: calendar.visibleMonthIndex,
          calendarExpanded: calendar.calendarExpanded,
          shelfExpanded: calendar.shelfExpanded,
          logsByDate: logs.logsByDate,
          selectedEntries: logs.selectedEntries,
          catalogSongs,
          isLoading: logs.isLoading,
          error: logs.error,
          searchQuery: search.searchQuery,
          searchResults: search.searchResults,
          searchLoading: search.searchLoading,
          isSaving: logs.isSaving,
        },
        actions: {
          setComposerMode,
          selectDate: calendar.selectDate,
          shiftWeek: calendar.shiftWeek,
          shiftMonth: calendar.shiftMonth,
          setCalendarExpanded: calendar.setCalendarExpanded,
          setShelfExpanded: calendar.setShelfExpanded,
          toggleShelfExpanded: calendar.toggleShelfExpanded,
          setSearchQuery,
          addSong,
          removeLog: logs.removeLog,
          writeReviewForLog,
          registerInput,
        },
        meta: {
          inputRef,
        },
      }}
    >
      {children}
    </ListeningLogContext>
  );
}
