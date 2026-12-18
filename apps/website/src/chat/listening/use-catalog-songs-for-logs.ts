import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ListeningLogView } from "#/lib/listening-logs";
import { catalogSongsQuery } from "#/lib/musickit";

/**
 * 記録した曲の、試聴に使うカタログの曲を読み込み、Apple Music の曲 ID で引ける形にする。
 * 棚のジャケットを再生と切り離して出さないために使う（Apple Developer Program License Agreement 3.3.6(D)）。
 */
export function useCatalogSongsForLogs(logs: ReadonlyArray<ListeningLogView>) {
  const { data } = useQuery(catalogSongsQuery(logs.map((log) => log.song.appleSongId)));
  return useMemo(() => new Map((data ?? []).map((song) => [song.id, song])), [data]);
}
