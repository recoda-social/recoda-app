import { useInfiniteQuery } from "@tanstack/react-query";
import { groupPostsByDate } from "app-core/chat";
import { authorPostsInfiniteQuery } from "@/lib/queries.ts";

export function useHistory(publicId: string | null) {
  const query = useInfiniteQuery({
    ...authorPostsInfiniteQuery(publicId ?? ""),
    enabled: Boolean(publicId),
  });

  const posts = query.data?.pages.flatMap((page) => page.posts) ?? [];
  const groups = groupPostsByDate(posts);

  return {
    groups,
    isLoading: query.isLoading,
    isRefreshing: query.isRefetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    error: query.error?.message ?? null,
    refresh: () => void query.refetch(),
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) {
        void query.fetchNextPage();
      }
    },
  };
}
