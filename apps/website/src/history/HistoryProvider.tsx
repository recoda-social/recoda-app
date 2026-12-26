import type { ReactNode } from "react";
import { HistoryContext } from "./HistoryContext";
import { useHistoryPosts } from "./use-history-posts";

const EMPTY_META: Record<string, never> = {};

/** 投稿履歴の一覧取得とページネーションを管理し、子パーツへ配る。 */
export function HistoryProvider({ publicId, children }: { publicId: string; children: ReactNode }) {
  const history = useHistoryPosts(publicId);

  return (
    <HistoryContext
      value={{
        state: {
          groups: history.groups,
          catalogSongs: history.catalogSongs,
          isPending: history.isPending,
          errorMessage: history.error?.message ?? null,
          hasNextPage: history.hasNextPage,
          isFetchingNextPage: history.isFetchingNextPage,
        },
        actions: {
          loadMore: history.fetchNextPage,
        },
        meta: EMPTY_META,
      }}
    >
      {children}
    </HistoryContext>
  );
}
