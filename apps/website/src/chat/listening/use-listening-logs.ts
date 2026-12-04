import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import {
  createListeningLogMutation,
  deleteListeningLogMutation,
  listeningLogsQuery,
} from "#/lib/listening-logs";
import type { ListeningLogView } from "#/lib/listening-logs";
import { getQueryRangeForMonth } from "./calendar-utils";

type UseListeningLogsInput = {
  visibleYear: number;
  visibleMonthIndex: number;
  selectedDate: string;
};

// 表示している月の聴いた記録を取得し、追加と削除を受け持つ hook である。
export function useListeningLogs({
  visibleYear,
  visibleMonthIndex,
  selectedDate,
}: UseListeningLogsInput) {
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<Error | null>(null);

  const range = useMemo(
    () => getQueryRangeForMonth(visibleYear, visibleMonthIndex),
    [visibleYear, visibleMonthIndex],
  );

  const query = useQuery(listeningLogsQuery(range.from, range.to));

  const logsByDate = useMemo(() => {
    const map = new Map<string, Array<ListeningLogView>>();
    for (const log of query.data?.logs ?? []) {
      const list = map.get(log.listenedOn);
      if (list) {
        list.push(log);
      } else {
        map.set(log.listenedOn, [log]);
      }
    }
    return map;
  }, [query.data?.logs]);

  const selectedEntries = useMemo(
    () => logsByDate.get(selectedDate) ?? [],
    [logsByDate, selectedDate],
  );

  const addMutation = useMutation({
    ...createListeningLogMutation,
    onSuccess: () => {
      setMutationError(null);
      void queryClient.invalidateQueries({ queryKey: ["listening-logs"] });
    },
    onError: (error) => {
      setMutationError(error);
    },
  });

  const removeMutation = useMutation({
    ...deleteListeningLogMutation,
    onSuccess: () => {
      setMutationError(null);
      void queryClient.invalidateQueries({ queryKey: ["listening-logs"] });
    },
    onError: (error) => {
      setMutationError(error);
    },
  });

  const addLog = useCallback(
    (input: { songId: string; isrc: string; listenedOn: string }) => {
      addMutation.mutate(input);
    },
    [addMutation],
  );

  const removeLog = useCallback(
    (logId: string) => {
      removeMutation.mutate(logId);
    },
    [removeMutation],
  );

  return {
    logsByDate,
    selectedEntries,
    isLoading: query.isPending,
    error: mutationError ?? (query.isError ? query.error : null),
    isSaving: addMutation.isPending || removeMutation.isPending,
    addLog,
    removeLog,
  };
}
