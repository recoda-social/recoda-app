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
    onSuccess: (result) => setLike({ liked: result.likedByMe, count: result.likeCount }),
    onError: (error) => {
      setLike({ liked: post.likedByMe, count: post.likeCount });
      toaster.error(error.message);
    },
  });
  const toggle = () => {
    const liked = !like.liked;
    setLike((prev) => ({ liked, count: Math.max(0, prev.count + (liked ? 1 : -1)) }));
    mutation.mutate({ postId: post.id, liked });
  };
  return { ...like, toggle };
}
