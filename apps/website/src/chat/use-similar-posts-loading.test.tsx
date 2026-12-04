// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vite-plus/test";
import { useSimilarPostsLoading } from "./use-similar-posts-loading";

type SimilarPostsResponse = { posts: Array<never> };

/** テストの途中で、似た投稿の応答を返すための入れ物。 */
type PendingResponse = { resolve?: (value: SimilarPostsResponse) => void };

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useSimilarPostsLoading", () => {
  it("似た投稿を初めて読み込むあいだだけ true になる", async () => {
    const client = new QueryClient();
    const pending: PendingResponse = {};
    const response = new Promise<SimilarPostsResponse>((resolve) => {
      pending.resolve = resolve;
    });
    void client.query({
      queryKey: ["posts", "similar", "post-1", false],
      queryFn: () => response,
    });
    const { result } = renderHook(() => useSimilarPostsLoading("post-1"), {
      wrapper: wrapperFor(client),
    });
    expect(result.current).toBe(true);
    pending.resolve?.({ posts: [] });
    await waitFor(() => {
      expect(result.current).toBe(false);
    });
  });

  it("受け取ったあとの読み込み直しでは false のまま", async () => {
    const client = new QueryClient();
    client.setQueryData(["posts", "similar", "post-1", false], { posts: [] });
    const { result } = renderHook(() => useSimilarPostsLoading("post-1"), {
      wrapper: wrapperFor(client),
    });
    void client.refetchQueries({ queryKey: ["posts", "similar", "post-1"] });
    expect(result.current).toBe(false);
  });

  it("投稿がまだない（null）ときは false", () => {
    const { result } = renderHook(() => useSimilarPostsLoading(null), {
      wrapper: wrapperFor(new QueryClient()),
    });
    expect(result.current).toBe(false);
  });
});
