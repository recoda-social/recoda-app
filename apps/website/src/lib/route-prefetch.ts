import type { QueryClient } from "@tanstack/react-query";
import { meQuery } from "#/lib/auth";
import { postQuery } from "#/lib/posts";
import { authorPostsInfiniteQuery, profileQuery } from "#/lib/profile";

// ルートの loader から呼び、画面を描く前にデータの取得を始める。
// defaultPreload: "intent" と組み合わせると、リンクに触れた時点で取得が始まる。
// - 待たずに返す（呼び出し側は void で捨てる）。待つと、データが届くまで画面の切り替えが止まるため。
// - キャッシュにあるデータは取り直さない（staleTime: Infinity）。古いデータの取り直しは、画面の useQuery に任せる。
// - prefetchQuery は失敗しても reject しない。失敗は画面の useQuery が改めて取得して表示する。

export async function prefetchMe(queryClient: QueryClient) {
  await queryClient.prefetchQuery({ ...meQuery, staleTime: Infinity });
  return queryClient.getQueryData(meQuery.queryKey) ?? null;
}

export async function prefetchPost(queryClient: QueryClient, postId: string) {
  await queryClient.prefetchQuery({ ...postQuery(postId), staleTime: Infinity });
}

export async function prefetchOwnPosts(queryClient: QueryClient) {
  const me = await prefetchMe(queryClient);
  if (!me) {
    return;
  }
  await queryClient.prefetchInfiniteQuery({
    ...authorPostsInfiniteQuery(me.publicId),
    staleTime: Infinity,
  });
}

export async function prefetchOwnProfile(queryClient: QueryClient) {
  const me = await prefetchMe(queryClient);
  if (!me) {
    return;
  }
  await Promise.all([
    queryClient.prefetchQuery({ ...profileQuery(me.publicId), staleTime: Infinity }),
    queryClient.prefetchInfiniteQuery({
      ...authorPostsInfiniteQuery(me.publicId),
      staleTime: Infinity,
    }),
  ]);
}
