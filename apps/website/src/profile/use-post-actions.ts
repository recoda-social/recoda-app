import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import { useState } from "react";
import { useAppToast } from "#/shell/AppToasts";
import { authorPostsInfiniteQuery, deletePostMutation, setPostLikeMutation } from "#/lib/profile";
import type { AuthorPostsPage } from "#/lib/profile";
import { errorOf } from "#/lib/query";

// 投稿の削除といいねを行い、結果を投稿一覧のキャッシュに反映する hook である。
export function usePostActions(publicId: string) {
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [likingPostId, setLikingPostId] = useState<string | null>(null);
  const postsKey = authorPostsInfiniteQuery(publicId).queryKey;

  const deleteMutation = useMutation({
    ...deletePostMutation,
    onMutate: (postId) => {
      setDeletingPostId(postId);
    },
    onSuccess: (_data, postId) => {
      queryClient.setQueryData<InfiniteData<AuthorPostsPage, string | null>>(postsKey, (old) => {
        if (!old) {
          return old;
        }
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            posts: page.posts.filter((post) => post.id !== postId),
          })),
        };
      });
      toaster.success("投稿を削除しました");
    },
    onError: (error) => {
      toaster.error(error.message);
    },
    onSettled: () => {
      setDeletingPostId(null);
    },
  });

  const likeMutation = useMutation({
    ...setPostLikeMutation,
    onMutate: ({ postId }) => {
      setLikingPostId(postId);
    },
    onSuccess: (result, { postId }) => {
      queryClient.setQueryData<InfiniteData<AuthorPostsPage, string | null>>(postsKey, (old) => {
        if (!old) {
          return old;
        }
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            posts: page.posts.map((post) =>
              post.id === postId
                ? { ...post, likedByMe: result.likedByMe, likeCount: result.likeCount }
                : post,
            ),
          })),
        };
      });
    },
    onError: (error) => {
      toaster.error(error.message);
    },
    onSettled: () => {
      setLikingPostId(null);
    },
  });

  return {
    deletingPostId,
    likingPostId,
    // 失敗したときは onError がトーストで知らせ、Error を返す。
    deletePost: (postId: string) => errorOf(deleteMutation.mutateAsync(postId)),
    toggleLike: (postId: string, liked: boolean) =>
      errorOf(likeMutation.mutateAsync({ postId, liked })),
  };
}
