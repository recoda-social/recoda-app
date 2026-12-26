import type { PostView } from "app-core";
import { createCompoundContext } from "compound";

export type HistoryListItem =
  | { type: "header"; key: string; label: string }
  | { type: "post"; key: string; post: PostView };

type HistoryContextState = {
  items: ReadonlyArray<HistoryListItem>;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
};

type HistoryContextActions = {
  loadMore: () => void;
  refresh: () => void;
  openPost: (postId: string) => void;
  prefetchPost: (postId: string) => void;
};

export type HistoryContextValue = {
  state: HistoryContextState;
  actions: HistoryContextActions;
  meta: Record<string, never>;
};

export const [HistoryContext, useHistoryContext] = createCompoundContext<HistoryContextValue>(
  "History のパーツは HistoryProvider の中で使ってください",
);
