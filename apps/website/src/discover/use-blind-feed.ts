import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { catalogSongsQuery } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import { fetchBlindPosts } from "#/lib/posts";
import type { PostView } from "#/lib/posts";

const BATCH_SIZE = 8;

/**
 * ブラインド CD フィードの無限スクロール用データと、
 * 各曲の Apple Music 試聴 URL（catalogSongsQuery）をまとめて管理する。
 */
export function useBlindFeed() {
  const [posts, setPosts] = useState<Array<PostView>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetchingMore, setIsFetchingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadSeed, setReloadSeed] = useState(0);

  const inFlightRef = useRef(false);
  const generationRef = useRef(0);
  const seenIdsRef = useRef<Array<string>>([]);
  const pinnedPostRef = useRef<PostView | null>(null);

  useEffect(() => {
    const generation = ++generationRef.current;
    inFlightRef.current = true;
    seenIdsRef.current = [];

    const run = async () => {
      const result = await fetchBlindPosts({ limit: BATCH_SIZE, exclude: [] });
      if (generationRef.current !== generation) {
        return;
      }
      inFlightRef.current = false;
      if (result instanceof Error) {
        setErrorMessage(result.message);
        setIsLoading(false);
        return;
      }
      const incoming = result.posts.filter((p) => p.song !== null);
      const pinned = pinnedPostRef.current;
      const merged = pinned ? [pinned, ...incoming.filter((p) => p.id !== pinned.id)] : incoming;
      seenIdsRef.current = merged.map((p) => p.id);
      setPosts(merged);
      setErrorMessage(null);
      setHasMore(incoming.length >= BATCH_SIZE);
      setIsLoading(false);
    };

    void run();
    return () => {
      generationRef.current += 1;
      inFlightRef.current = false;
      setIsFetchingMore(false);
    };
  }, [reloadSeed]);

  const loadMore = useCallback(() => {
    if (!hasMore || inFlightRef.current) {
      return;
    }
    const generation = generationRef.current;
    inFlightRef.current = true;
    setIsFetchingMore(true);

    void fetchBlindPosts({ limit: BATCH_SIZE, exclude: seenIdsRef.current }).then((result) => {
      if (generationRef.current !== generation) {
        return;
      }
      inFlightRef.current = false;
      setIsFetchingMore(false);
      if (result instanceof Error) {
        return;
      }
      const incoming = result.posts.filter((p) => p.song !== null);
      const existing = new Set(seenIdsRef.current);
      const unique = incoming.filter((p) => !existing.has(p.id));
      for (const p of unique) {
        seenIdsRef.current.push(p.id);
      }
      if (unique.length > 0) {
        setPosts((prev) => [...prev, ...unique]);
      }
      setHasMore(incoming.length >= BATCH_SIZE);
    });
  }, [hasMore]);

  const prependPost = useCallback((post: PostView) => {
    pinnedPostRef.current = post;
    if (!seenIdsRef.current.includes(post.id)) {
      seenIdsRef.current = [post.id, ...seenIdsRef.current];
    }
    setPosts((prev) => [post, ...prev.filter((item) => item.id !== post.id)]);
  }, []);

  const reload = useCallback(() => {
    pinnedPostRef.current = null;
    setIsLoading(true);
    setHasMore(true);
    setErrorMessage(null);
    setReloadSeed((s) => s + 1);
  }, []);

  const appleSongIds = useMemo(
    () => posts.flatMap((p) => (p.song?.appleSongId ? [p.song.appleSongId] : [])),
    [posts],
  );
  const catalogQuery = useQuery(catalogSongsQuery(appleSongIds));

  const songsById = useMemo(() => {
    const map = new Map<string, AppleSong>();
    for (const song of catalogQuery.data ?? []) {
      map.set(song.id, song);
    }
    return map;
  }, [catalogQuery.data]);

  return {
    posts,
    songsById,
    isLoading,
    isFetchingMore,
    hasMore,
    errorMessage,
    loadMore,
    prependPost,
    reload,
  };
}
