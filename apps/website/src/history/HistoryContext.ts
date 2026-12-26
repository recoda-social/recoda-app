import type { PostDateGroup } from "app-core/chat";
import { createCompoundContext } from "compound";
import type { AppleSong } from "#/lib/musickit";

type HistoryCatalogSongs = {
  byId: ReadonlyMap<string, AppleSong>;
  byIsrc: ReadonlyMap<string, AppleSong>;
};

export type HistoryContextValue = {
  state: {
    groups: ReadonlyArray<PostDateGroup>;
    catalogSongs: HistoryCatalogSongs;
    isPending: boolean;
    errorMessage: string | null;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
  };
  actions: {
    loadMore: () => void;
  };
  meta: Record<string, never>;
};

export const [HistoryContext, useHistory] = createCompoundContext<HistoryContextValue>(
  "useHistory は HistoryProvider の中で使う",
);
