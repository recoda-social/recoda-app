import { useQuery } from "@tanstack/react-query";
import type { PostView } from "app-core";
import { useState, useSyncExternalStore } from "react";
import { haptics } from "@/lib/haptics.ts";
import { fetchBlindPosts } from "@/lib/queries.ts";
import { toQueryFn } from "@/lib/query.ts";
import { mobileBlindCdSfx } from "./blind-cd-sfx.ts";

export function useDiscover() {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [unsealedIds, setUnsealedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [shuffleSeed, setShuffleSeed] = useState(0);

  const muted = useSyncExternalStore(
    (cb) => mobileBlindCdSfx.subscribe(cb),
    () => mobileBlindCdSfx.isMuted(),
    () => false,
  );

  const feed = useQuery({
    queryKey: ["posts", "blind", "feed", shuffleSeed],
    queryFn: toQueryFn(({ signal }) => fetchBlindPosts({ limit: 18 }, signal)),
    // フィードは呼ぶたびに中身が変わる。引き直すのは、シャッフルと引っ張って更新のときだけにする。
    staleTime: Number.POSITIVE_INFINITY,
  });

  const posts: Array<PostView> = feed.data?.posts ?? [];
  const focusedPost = focusedId ? (posts.find((p) => p.id === focusedId) ?? null) : null;

  const openPost = (postId: string) => {
    haptics.selection();
    setFocusedId(postId);
  };

  const closeFocused = () => {
    mobileBlindCdSfx.stopCoverRub();
    mobileBlindCdSfx.stopSealPeel();
    setFocusedId(null);
  };

  const unsealFocused = () => {
    if (!focusedPost) {
      return;
    }
    setUnsealedIds((prev) => new Set(prev).add(focusedPost.id));
  };

  const shuffle = () => {
    haptics.impactLight();
    setShuffleSeed((s) => s + 1);
  };

  const toggleMute = () => {
    haptics.selection();
    mobileBlindCdSfx.setMuted(!muted);
  };

  return {
    posts,
    isLoading: feed.isLoading,
    isRefreshing: feed.isRefetching,
    error: feed.error?.message ?? null,
    retry: () => void feed.refetch(),
    focusedPost,
    focusedUnsealed: focusedPost ? unsealedIds.has(focusedPost.id) : false,
    muted,
    openPost,
    closeFocused,
    unsealFocused,
    shuffle,
    toggleMute,
  };
}
