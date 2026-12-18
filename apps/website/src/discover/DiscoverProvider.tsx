import { tryFn } from "errore";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { useAuth } from "#/auth/AuthContext";
import { authClient } from "#/lib/auth-client";
import { fetchPost } from "#/lib/posts";
import type { PostView } from "#/lib/posts";
import { usePreviewPlayer } from "#/songs/preview-player";
import { blindCdSfx } from "./blind-cd-sfx";
import { prewarmBlindCdSnapshots } from "./blind-cd-snapshot";
import { DiscoverContext } from "./DiscoverContext";
import type { FocusTarget } from "./DiscoverContext";
import { useBlindFeed } from "./use-blind-feed";
import { useBlindQuota } from "./use-blind-quota";
import type { BlindGateKind } from "./use-blind-quota";

const PENDING_POST_KEY = "recoda:blind-pending-post-id";
const PENDING_POST_TTL_MS = 30 * 60 * 1000;

function savePendingPostId(postId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  tryFn(() => {
    window.localStorage.setItem(PENDING_POST_KEY, `${Date.now()}:${postId}`);
  });
}

function consumePendingPostId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = tryFn(() => window.localStorage.getItem(PENDING_POST_KEY));
  tryFn(() => window.localStorage.removeItem(PENDING_POST_KEY));
  if (raw instanceof Error || !raw) {
    return null;
  }
  const sep = raw.indexOf(":");
  if (sep <= 0) {
    return null;
  }
  const savedAt = Number(raw.slice(0, sep));
  const postId = raw.slice(sep + 1);
  if (!postId || !Number.isFinite(savedAt) || Date.now() - savedAt > PENDING_POST_TTL_MS) {
    return null;
  }
  return postId;
}

/**
 * ブラインド CD 発見画面のすべての状態（フィード・残数クォータ・フォーカス・試聴再生・ミュート）を管理する Provider。
 * 配下の compound パーツは useDiscover() 経由で state / actions / meta にアクセスする。
 */
export function DiscoverProvider({ children }: { children: ReactNode }) {
  const { state: authState } = useAuth();
  const authenticated = Boolean(authState.user);
  const { remaining, quota, isQuotaLoaded, checkGate, recordOpen } = useBlindQuota({
    authenticated,
    authPending: authState.isPending,
  });
  const {
    posts,
    songsById,
    isLoading,
    isFetchingMore,
    hasMore,
    errorMessage,
    loadMore,
    prependPost,
    reload,
  } = useBlindFeed();

  const player = usePreviewPlayer();
  const {
    toggle,
    close: closePlayer,
    setMuted: setPlayerMuted,
    unlock: unlockPlayer,
  } = player.actions;
  const activePlayingId = player.state.playingId;
  const playerStatus = player.state.status;
  const muted = useSyncExternalStore(
    (fn) => blindCdSfx.subscribe(fn),
    () => blindCdSfx.isMuted(),
    () => false,
  );

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [focusedTarget, setFocusedTarget] = useState<FocusTarget | null>(null);
  const [focusedUnsealed, setFocusedUnsealed] = useState(false);
  const [activeGate, setActiveGate] = useState<BlindGateKind | null>(null);
  const [pendingPlaySongId, setPendingPlaySongId] = useState<string | null>(null);
  const playedPendingRef = useRef<string | null>(null);

  useEffect(() => {
    setPlayerMuted(muted);
  }, [muted, setPlayerMuted]);

  useEffect(() => {
    blindCdSfx.preload();
    return () => {
      closePlayer();
      setPlayerMuted(false);
    };
  }, [closePlayer, setPlayerMuted]);

  useEffect(() => {
    if (posts.length > 0) {
      prewarmBlindCdSnapshots(posts);
    }
  }, [posts]);

  // ログイン前に開こうとしていたブラインド CD があれば、ログイン後にその CD を復元してフォーカス表示する
  useEffect(() => {
    if (!authenticated) {
      return;
    }
    const pendingPostId = consumePendingPostId();
    if (!pendingPostId) {
      return;
    }
    let cancelled = false;
    void fetchPost(pendingPostId).then((post) => {
      if (cancelled || post instanceof Error || !post.song) {
        return;
      }
      prependPost(post);
      setFocusedTarget({ post, originRect: null, snapshotUrl: null });
      setFocusedUnsealed(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authenticated, prependPost]);

  useEffect(() => {
    if (!pendingPlaySongId || playedPendingRef.current === pendingPlaySongId) {
      return;
    }
    const catalogSong = songsById.get(pendingPlaySongId);
    if (catalogSong) {
      playedPendingRef.current = pendingPlaySongId;
      toggle(catalogSong);
    }
  }, [pendingPlaySongId, songsById, toggle]);

  const startPlayback = useCallback(
    (post: PostView) => {
      const appleSongId = post.song?.appleSongId;
      if (!appleSongId) {
        return;
      }
      const catalogSong = songsById.get(appleSongId);
      if (catalogSong) {
        setPendingPlaySongId(null);
        playedPendingRef.current = null;
        toggle(catalogSong);
      } else {
        playedPendingRef.current = null;
        setPendingPlaySongId(appleSongId);
      }
    },
    [songsById, toggle],
  );

  const toggleMute = useCallback(() => {
    blindCdSfx.unlock();
    unlockPlayer();
    blindCdSfx.setMuted(!blindCdSfx.isMuted());
  }, [unlockPlayer]);

  const selectPost = useCallback(
    (target: FocusTarget) => {
      blindCdSfx.unlock();
      unlockPlayer();
      setFocusedTarget(target);
      setFocusedUnsealed(false);
    },
    [unlockPlayer],
  );

  const unsealFocused = useCallback(
    (source: "tap" | "peel") => {
      if (!focusedTarget) {
        return;
      }
      const { post } = focusedTarget;
      const gate = checkGate(post.id);
      if (gate) {
        setActiveGate(gate);
        return;
      }

      const openNow = () => {
        if (source === "tap") {
          blindCdSfx.playSealPeel();
        }
        setFocusedUnsealed(true);
        if ("vibrate" in navigator) {
          navigator.vibrate(12);
        }
        startPlayback(post);
      };

      // ログイン済みでクォータ未取得の間は先行開封せず、サーバー許可を確認してから開封する
      if (authenticated && !isQuotaLoaded) {
        void recordOpen(post.id).then((result) => {
          if (!result.allowed) {
            setActiveGate(result.gate);
            return;
          }
          openNow();
        });
        return;
      }

      openNow();
      void recordOpen(post.id).then((result) => {
        if (!result.allowed) {
          closePlayer();
          setFocusedUnsealed(false);
          setActiveGate(result.gate);
        }
      });
    },
    [
      authenticated,
      checkGate,
      closePlayer,
      focusedTarget,
      isQuotaLoaded,
      recordOpen,
      startPlayback,
    ],
  );

  const toggleFocusedPlay = useCallback(() => {
    if (focusedTarget) {
      startPlayback(focusedTarget.post);
    }
  }, [focusedTarget, startPlayback]);

  const closeFocus = useCallback(() => {
    closePlayer();
    setPendingPlaySongId(null);
    playedPendingRef.current = null;
    setFocusedUnsealed(false);
    setFocusedTarget(null);
  }, [closePlayer]);

  const shuffle = useCallback(() => {
    closePlayer();
    setFocusedUnsealed(false);
    setFocusedTarget(null);
    setPendingPlaySongId(null);
    playedPendingRef.current = null;
    scrollerRef.current?.scrollTo({ top: 0, behavior: "instant" });
    reload();
  }, [closePlayer, reload]);

  const openQuotaGate = useCallback(() => {
    setActiveGate(authenticated ? "review" : "signup");
  }, [authenticated]);

  const closeGate = useCallback(() => {
    setActiveGate(null);
  }, []);

  const signInFromGate = useCallback(() => {
    if (focusedTarget) {
      savePendingPostId(focusedTarget.post.id);
    }
    void authClient.signIn.social({ provider: "google", callbackURL: "/discover" });
  }, [focusedTarget]);

  const focusedSongId = focusedTarget?.post.song?.appleSongId;
  const focusedPlaying =
    Boolean(focusedSongId) && activePlayingId === focusedSongId && playerStatus === "playing";
  const focusedGate = focusedTarget ? checkGate(focusedTarget.post.id) : null;

  const actions = useMemo(
    () => ({
      loadMore,
      reload,
      shuffle,
      toggleMute,
      selectPost,
      unsealFocused,
      toggleFocusedPlay,
      closeFocus,
      openQuotaGate,
      closeGate,
      signInFromGate,
    }),
    [
      loadMore,
      reload,
      shuffle,
      toggleMute,
      selectPost,
      unsealFocused,
      toggleFocusedPlay,
      closeFocus,
      openQuotaGate,
      closeGate,
      signInFromGate,
    ],
  );

  const meta = useMemo(() => ({ scrollerRef }), []);

  return (
    <DiscoverContext
      value={{
        state: {
          posts,
          isLoading,
          isFetchingMore,
          hasMore,
          errorMessage,
          authenticated,
          remaining,
          premium: quota?.premium ?? false,
          muted,
          focusedTarget,
          focusedUnsealed,
          focusedPlaying,
          focusedGate,
          activeGate,
        },
        actions,
        meta,
      }}
    >
      {children}
    </DiscoverContext>
  );
}
