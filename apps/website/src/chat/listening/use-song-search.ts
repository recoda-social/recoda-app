import { useEffect, useState } from "react";
import { searchSongs } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";

// 入力された語で曲を検索し、結果と読み込み中かどうかを返す hook である。
// enabled が false のあいだは検索せず、結果を空として見せる。
export function useSongSearch(enabled: boolean) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Array<AppleSong>>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const trimmedQuery = enabled ? searchQuery.trim() : "";

  useEffect(() => {
    if (!trimmedQuery) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      void searchSongs(trimmedQuery).then((songs) => {
        if (cancelled) {
          return;
        }
        setSearchResults(songs instanceof Error ? [] : songs);
        setSearchLoading(false);
      });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery]);

  return {
    searchQuery,
    setSearchQuery,
    searchResults: trimmedQuery ? searchResults : [],
    searchLoading: trimmedQuery ? searchLoading : false,
  };
}
