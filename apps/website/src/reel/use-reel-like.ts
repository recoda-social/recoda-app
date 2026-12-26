import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { setPostLikeMutation } from "#/lib/profile";
import { useAppToast } from "#/shell/AppToasts";
import type { ReelPost } from "./reel-posts";

/** リールの感想のいいね。押したらすぐ切り替え、失敗したら元に戻してトーストで知らせる。 */
export function useReelLike(post: ReelPost) {
  const [like, setLike] = useState({ liked: post.likedByMe, count: post.likeCount });
  const { actions: toaster } = useAppToast();
  const mutation = useMutation({
    ...setPostLikeMutation,
    onMutate: ({ liked }) => {
      const previous = like;
      setLike((prev) => ({ liked, count: Math.max(0, prev.count + (liked ? 1 : -1)) }));
      return previous;
    },
    onSuccess: (result) => setLike({ liked: result.likedByMe, count: result.likeCount }),
    onError: (error, _variables, previous) => {
      if (previous) {
        setLike(previous);
      }
      toaster.error(error.message);
    },
  });
  const toggle = () => {
    mutation.mutate({ postId: post.id, liked: !like.liked });
  };
  return { ...like, toggle };
}
