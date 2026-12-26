import { useMutation } from "@tanstack/react-query";
import type { ReelPost } from "app-core/playback";
import { useState } from "react";
import { haptics } from "@/lib/haptics.ts";
import { setPostLikeMutation } from "@/lib/queries.ts";

/** リールの感想のいいね。押したらすぐ切り替え、失敗したら元に戻す（web の useReelLike と同じ）。 */
export function useReelLike(post: ReelPost) {
  const [like, setLike] = useState({ liked: post.likedByMe, count: post.likeCount });
  const mutation = useMutation({
    ...setPostLikeMutation,
    onMutate: ({ liked }) => {
      const previous = like;
      haptics.impactLight();
      setLike((prev) => ({ liked, count: Math.max(0, prev.count + (liked ? 1 : -1)) }));
      return previous;
    },
    onSuccess: (result) => setLike({ liked: result.likedByMe, count: result.likeCount }),
    onError: (_error, _variables, previous) => {
      if (previous) {
        setLike(previous);
      }
      haptics.error();
    },
  });
  const toggle = () => {
    mutation.mutate({ postId: post.id, liked: !like.liked });
  };
  return { ...like, toggle };
}
