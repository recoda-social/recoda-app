import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppleSong, ListeningLogView } from "app-core";
import {
  buildMonthGrid,
  getQueryRangeForMonth,
  getTodayDateKey,
  getWeekContaining,
  parseDateKey,
  shiftDateKey,
} from "app-core/chat";
import { useMemo, useState } from "react";
import { haptics } from "@/lib/haptics.ts";
import {
  createListeningLogMutation,
  deleteListeningLogMutation,
  listeningLogsQuery,
} from "@/lib/queries.ts";
import { fromMutateAsync } from "@/lib/query.ts";

export function useListeningCalendar(enabled: boolean) {
  const queryClient = useQueryClient();
  const [todayKey] = useState(getTodayDateKey);
  const todayParts = parseDateKey(todayKey);

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleYear, setVisibleYear] = useState(todayParts.year);
  const [visibleMonthIndex, setVisibleMonthIndex] = useState(todayParts.monthIndex);
  const [expanded, setExpanded] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const range = getQueryRangeForMonth(visibleYear, visibleMonthIndex);

  const logsQuery = useQuery({
    ...listeningLogsQuery(range.from, range.to),
    enabled,
    staleTime: 30_000,
  });

  const createLog = useMutation(createListeningLogMutation);
  const deleteLog = useMutation(deleteListeningLogMutation);

  const logsByDate = useMemo(() => {
    const map = new Map<string, Array<ListeningLogView>>();
    for (const log of logsQuery.data?.logs ?? []) {
      const list = map.get(log.listenedOn);
      if (list) {
        list.push(log);
      } else {
        map.set(log.listenedOn, [log]);
      }
    }
    return map;
  }, [logsQuery.data?.logs]);

  const weekCells = useMemo(
    () => getWeekContaining(selectedDate, todayKey),
    [selectedDate, todayKey],
  );
  const monthWeeks = useMemo(() => {
    const flat = buildMonthGrid(visibleYear, visibleMonthIndex, todayKey);
    const weeks: Array<typeof flat> = [];
    for (let i = 0; i < flat.length; i += 7) {
      weeks.push(flat.slice(i, i + 7));
    }
    return weeks;
  }, [visibleYear, visibleMonthIndex, todayKey]);

  const selectedLogs = logsByDate.get(selectedDate) ?? [];

  const selectDate = (dateKey: string) => {
    haptics.selection();
    setSelectedDate(dateKey);
    const parsed = parseDateKey(dateKey);
    setVisibleYear(parsed.year);
    setVisibleMonthIndex(parsed.monthIndex);
  };

  const shiftMonth = (delta: number) => {
    haptics.selection();
    const date = new Date(visibleYear, visibleMonthIndex + delta, 1);
    setVisibleYear(date.getFullYear());
    setVisibleMonthIndex(date.getMonth());
  };

  const prevPeriod = () => {
    if (expanded) {
      shiftMonth(-1);
    } else {
      selectDate(shiftDateKey(selectedDate, -7));
    }
  };

  const nextPeriod = () => {
    if (expanded) {
      shiftMonth(1);
    } else {
      selectDate(shiftDateKey(selectedDate, 7));
    }
  };

  const recordSong = async (song: AppleSong) => {
    setActionError(null);
    const isrc = song.attributes.isrc;
    if (!isrc) {
      setActionError("この曲は ISRC が見つからないため記録できません");
      haptics.error();
      return false;
    }
    const res = await fromMutateAsync(
      createLog.mutateAsync({
        songId: song.id,
        isrc,
        listenedOn: selectedDate,
      }),
    );
    if (res instanceof Error) {
      setActionError(res.message);
      haptics.error();
      return false;
    }
    haptics.success();
    await queryClient.invalidateQueries({ queryKey: ["listening-logs"] });
    return true;
  };

  const removeLog = async (logId: string) => {
    setActionError(null);
    const res = await fromMutateAsync(deleteLog.mutateAsync(logId));
    if (res instanceof Error) {
      setActionError(res.message);
      haptics.error();
      return false;
    }
    haptics.selection();
    await queryClient.invalidateQueries({ queryKey: ["listening-logs"] });
    return true;
  };

  return {
    todayKey,
    selectedDate,
    visibleYear,
    visibleMonthIndex,
    expanded,
    weekCells,
    monthWeeks,
    logsByDate,
    selectedLogs,
    isRecording: createLog.isPending,
    actionError,
    selectDate,
    prevPeriod,
    nextPeriod,
    toggleExpanded: () => {
      haptics.selection();
      setExpanded((prev) => !prev);
    },
    recordSong,
    removeLog,
  };
}
