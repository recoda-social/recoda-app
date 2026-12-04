import { useEffect, useState } from "react";
import { searchSongs } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import { parseSongTrigger } from "./use-composer-draft";

// 下書きの先頭の @ や / から曲検索のメニューの開閉を決め、候補の取得とハイライトの位置を持つ。
export function useSongSearch({
  draft,
  searchDismissed,
}: {
  draft: string;
  searchDismissed: boolean;
}) {
  const [songs, setSongs] = useState<Array<AppleSong>>([]);
  const [songsLoading, setSongsLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const triggerMatch = parseSongTrigger(draft);
  const menuOpen = triggerMatch !== null && !searchDismissed;
  const searchQuery = triggerMatch?.query.trim() ?? "";
  const activeSearchQuery = menuOpen ? searchQuery : "";

  // 曲検索のメニューが開いている間、入力に合わせて候補を debounce 付きで取得する。
  useEffect(() => {
    if (!activeSearchQuery) {
      return;
    }

    let cancelled = false;

    const timer = window.setTimeout(() => {
      setSongsLoading(true);
      void searchSongs(activeSearchQuery).then((result) => {
        if (cancelled) {
          return;
        }
        setSongs(result instanceof Error ? [] : result);
        setHighlightedIndex(0);
        setSongsLoading(false);
      });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeSearchQuery]);

  const moveHighlight = (direction: -1 | 1) => {
    if (songs.length === 0) {
      return;
    }
    setHighlightedIndex((prev) => (prev + direction + songs.length) % songs.length);
  };

  return {
    searchTrigger: triggerMatch?.trigger ?? null,
    searchQuery,
    menuOpen,
    songs: activeSearchQuery ? songs : [],
    songsLoading: activeSearchQuery ? songsLoading : false,
    highlightedIndex: activeSearchQuery ? highlightedIndex : 0,
    highlightSong: setHighlightedIndex,
    moveHighlight,
  };
}
