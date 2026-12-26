import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { haptics } from "@/lib/haptics.ts";
import {
  deletePostMutation,
  postQuery,
  setPostLikeMutation,
  sharePostMutation,
  similarPostsQuery,
} from "@/lib/queries.ts";
import { fromMutateAsync } from "@/lib/query.ts";
import { sharePostNative } from "@/lib/share.ts";

export function usePostDetail(postId: string) {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const detail = useQuery({
    ...postQuery(postId),
    enabled: Boolean(postId),
  });

  const similar = useQuery({
    ...similarPostsQuery(postId, false),
    enabled: Boolean(postId) && Boolean(detail.data),
  });

  const likeMutation = useMutation(setPostLikeMutation);
  const shareMutation = useMutation(sharePostMutation);
  const deleteMutation = useMutation(deletePostMutation);

  const toggleLike = async () => {
    const post = detail.data;
    if (!post) {
      return;
    }
    setActionError(null);
    const res = await fromMutateAsync(
      likeMutation.mutateAsync({ postId: post.id, liked: !post.likedByMe }),
    );
    if (res instanceof Error) {
      setActionError(res.message);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["posts", "detail", postId] });
  };

  const share = async () => {
    const post = detail.data;
    if (!post) {
      return;
    }
    setActionError(null);
    const marked = await fromMutateAsync(shareMutation.mutateAsync(post.id));
    if (marked instanceof Error) {
      setActionError(marked.message);
      return;
    }
    const nativeResult = await sharePostNative({
      postId: post.id,
      songTitle: post.song?.title,
      artistName: post.song?.artistName,
    });
    if (nativeResult instanceof Error) {
      setActionError(nativeResult.message);
      return;
    }
    haptics.success();
    void queryClient.invalidateQueries({ queryKey: ["posts", "detail", postId] });
    void queryClient.invalidateQueries({ queryKey: ["users", "posts"] });
  };

  const remove = async (): Promise<boolean> => {
    setActionError(null);
    const res = await fromMutateAsync(deleteMutation.mutateAsync(postId));
    if (res instanceof Error) {
      setActionError(res.message);
      return false;
    }
    haptics.success();
    void queryClient.invalidateQueries({ queryKey: ["users", "posts"] });
    return true;
  };

  return {
    post: detail.data ?? null,
    isLoading: detail.isPending,
    error: detail.error?.message ?? null,
    similarPosts: similar.data?.posts ?? [],
    similarLoading: similar.isPending,
    actionError,
    toggleLike,
    share,
    remove,
  };
}
