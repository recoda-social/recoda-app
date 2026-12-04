import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { groupPostsByDate } from "#/chat/history-groups";
import { catalogSongsQuery } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import { authorPostsInfiniteQuery } from "#/lib/profile";

// 投稿履歴を日付ごとにまとめて取得し、試聴に使うカタログの曲を引ける形にする hook である。
export function useHistoryPosts(publicId: string) {
  const postsQuery = useInfiniteQuery(authorPostsInfiniteQuery(publicId));

  const posts = useMemo(
    () => postsQuery.data?.pages.flatMap((page) => page.posts) ?? [],
    [postsQuery.data],
  );
  const groups = useMemo(() => groupPostsByDate(posts), [posts]);

  const songIds = useMemo(
    () => posts.map((post) => post.song?.appleSongId).filter((id): id is string => Boolean(id)),
    [posts],
  );
  const catalogQuery = useQuery(catalogSongsQuery(songIds));

  const catalogSongs = useMemo(() => {
    const byId = new Map<string, AppleSong>();
    const byIsrc = new Map<string, AppleSong>();
    for (const song of catalogQuery.data ?? []) {
      byId.set(song.id, song);
      if (song.attributes.isrc) {
        byIsrc.set(song.attributes.isrc.toUpperCase(), song);
      }
    }
    return { byId, byIsrc };
  }, [catalogQuery.data]);

  return {
    groups,
    catalogSongs,
    isPending: postsQuery.isPending,
    error: postsQuery.isError ? postsQuery.error : null,
    hasNextPage: postsQuery.hasNextPage,
    isFetchingNextPage: postsQuery.isFetchingNextPage,
    fetchNextPage: () => void postsQuery.fetchNextPage(),
  };
}
