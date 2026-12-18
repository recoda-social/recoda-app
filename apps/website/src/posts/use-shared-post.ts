import { useQuery } from "@tanstack/react-query";
import { sharedPostQuery } from "#/lib/posts";

/** 共有済みの投稿と、似た感想の件数を読む（未ログインでも使える）。 */
export function useSharedPost(postId: string) {
  return useQuery(sharedPostQuery(postId));
}
