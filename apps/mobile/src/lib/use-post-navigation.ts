import { noop, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { postQuery } from "./queries.ts";

/** 投稿の詳細への移動。押し始めで prefetchPost を呼ぶと、指を離すまでの間に取得が始まる。 */
export function usePostNavigation() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return {
    prefetchPost: (postId: string) => {
      // 失敗は、開いた画面の useQuery が取り直して表示する。
      void queryClient.query(postQuery(postId)).catch(noop);
    },
    openPost: (postId: string) => {
      router.push({ pathname: "/posts/[postId]", params: { postId } });
    },
  };
}
