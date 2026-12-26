import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { tryFn } from "errore";
import { getLoadedMusicKit, getMusicKit } from "#/lib/musickit";
import {
  AppleMusicAuthorizeError,
  AppleMusicUnauthorizeError,
  FullPlaybackError,
} from "./playback-errors";
import type { PlaybackError } from "./playback-errors";
import type { MusicKitInstance } from "#/lib/musickit";
import type { PlayerMode } from "./preview-player";
import { mapPlaybackState } from "./use-playback-state";
import type { PlaybackSetters } from "./use-playback-state";

/** Apple Music と連携し、連携できたかを返す。 */
async function authorizeMusicKit({
  bindMusicKitEvents,
  setError,
  setIsAppleMusicAuthorized,
  setIsAuthorizingAppleMusic,
}: {
  bindMusicKitEvents: (music: MusicKitInstance) => void;
  setError: (error: PlaybackError | null) => void;
  setIsAppleMusicAuthorized: (authorized: boolean) => void;
  setIsAuthorizingAppleMusic: (authorizing: boolean) => void;
}) {
  setError(null);
  setIsAuthorizingAppleMusic(true);
  const authorized = await connectMusicKit(bindMusicKitEvents);
  setIsAuthorizingAppleMusic(false);
  if (authorized instanceof Error) {
    setError(authorized);
    return false;
  }
  setIsAppleMusicAuthorized(authorized);
  return authorized;
}

async function connectMusicKit(bindMusicKitEvents: (music: MusicKitInstance) => void) {
  // Safari のポップアップブロックを避けるため、読み込み済みなら await なしで authorize() を呼ぶ
  const music = getLoadedMusicKit() ?? (await getMusicKit());
  if (music instanceof Error) {
    return music;
  }
  bindMusicKitEvents(music);
  if (!music.isAuthorized) {
    const authorized = await music
      .authorize()
      .catch((error: unknown) => new AppleMusicAuthorizeError({ cause: error }));
    if (authorized instanceof Error) {
      return authorized;
    }
  }
  return Boolean(music.isAuthorized);
}

/**
 * MusicKit のイベントを購読し、認可状態と再生状態に反映する。
 * 再生状態はフル再生中だけ反映する。
 */
function subscribeMusicKitEvents(
  music: MusicKitInstance,
  {
    modeRef,
    setters,
    setIsAppleMusicAuthorized,
  }: {
    modeRef: RefObject<PlayerMode | null>;
    setters: PlaybackSetters;
    setIsAppleMusicAuthorized: (authorized: boolean) => void;
  },
) {
  const { setStatus, setCurrentTime, setDuration, setError } = setters;
  const onAuthChange = () => {
    setIsAppleMusicAuthorized(Boolean(music.isAuthorized));
  };
  const onStateChange = (event: unknown) => {
    if (modeRef.current !== "full") {
      return;
    }
    if (music.isPlaying) {
      setStatus("playing");
      return;
    }
    const eventState =
      typeof event === "object" &&
      event !== null &&
      "state" in event &&
      typeof event.state === "number"
        ? event.state
        : undefined;
    const nextState = eventState ?? music.playbackState;
    setStatus(mapPlaybackState(nextState));
  };
  const onTimeChange = (event: unknown) => {
    if (modeRef.current !== "full") {
      return;
    }
    const eventTime =
      typeof event === "object" &&
      event !== null &&
      "currentPlaybackTime" in event &&
      typeof event.currentPlaybackTime === "number"
        ? event.currentPlaybackTime
        : undefined;
    const eventDuration =
      typeof event === "object" &&
      event !== null &&
      "currentPlaybackDuration" in event &&
      typeof event.currentPlaybackDuration === "number"
        ? event.currentPlaybackDuration
        : undefined;
    const nextTime = eventTime ?? music.currentPlaybackTime;
    const nextDuration = eventDuration ?? music.currentPlaybackDuration;
    if (typeof nextTime === "number" && Number.isFinite(nextTime)) {
      setCurrentTime(nextTime);
    }
    if (typeof nextDuration === "number" && Number.isFinite(nextDuration) && nextDuration > 0) {
      setDuration(nextDuration);
    }
  };
  const onPlaybackError = (event: unknown) => {
    if (modeRef.current !== "full") {
      return;
    }
    setStatus("paused");
    setError(new FullPlaybackError({ cause: event }));
  };

  music.addEventListener("authorizationStatusDidChange", onAuthChange);
  music.addEventListener("playbackStateDidChange", onStateChange);
  music.addEventListener("playbackTimeDidChange", onTimeChange);
  music.addEventListener("mediaPlaybackError", onPlaybackError);

  return () => {
    music.removeEventListener("authorizationStatusDidChange", onAuthChange);
    music.removeEventListener("playbackStateDidChange", onStateChange);
    music.removeEventListener("playbackTimeDidChange", onTimeChange);
    music.removeEventListener("mediaPlaybackError", onPlaybackError);
  };
}

/**
 * MusicKit の読み込み・イベントの購読・Apple Music との連携（認可と解除）を扱う。
 * イベントはフル再生中だけ再生状態に反映する。
 */
export function useAppleMusicConnection({
  modeRef,
  setters,
}: {
  modeRef: RefObject<PlayerMode | null>;
  setters: PlaybackSetters;
}) {
  const boundMusicRef = useRef<MusicKitInstance | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const [isAppleMusicAuthorized, setIsAppleMusicAuthorized] = useState(false);
  const [isAuthorizingAppleMusic, setIsAuthorizingAppleMusic] = useState(false);
  const { setError, resetPlayback } = setters;

  const getMusic = useCallback(() => getLoadedMusicKit() ?? boundMusicRef.current, []);

  const bindMusicKitEvents = useCallback(
    (music: MusicKitInstance) => {
      if (boundMusicRef.current === music) {
        return;
      }
      unsubscribeRef.current?.();
      boundMusicRef.current = music;
      setIsAppleMusicAuthorized(Boolean(music.isAuthorized));
      unsubscribeRef.current = subscribeMusicKitEvents(music, {
        modeRef,
        setters,
        setIsAppleMusicAuthorized,
      });
    },
    [modeRef, setters],
  );

  useEffect(() => {
    return () => {
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      // MusicKit が未再生のまま stop() で例外を出すことがあるため、失敗は無視する
      tryFn(() => boundMusicRef.current?.stop());
      boundMusicRef.current = null;
    };
  }, []);

  const preloadAppleMusic = useCallback(() => {
    const existing = getLoadedMusicKit();
    if (existing) {
      bindMusicKitEvents(existing);
      return;
    }
    void getMusicKit().then((music) => {
      // 事前読み込みの失敗は黙って無視し、実際の操作時に再試行する
      if (!(music instanceof Error)) {
        bindMusicKitEvents(music);
      }
    });
  }, [bindMusicKitEvents]);

  const authorizeAppleMusic = useCallback(
    () =>
      authorizeMusicKit({
        bindMusicKitEvents,
        setError,
        setIsAppleMusicAuthorized,
        setIsAuthorizingAppleMusic,
      }),
    [bindMusicKitEvents, setError],
  );

  const unauthorizeAppleMusic = useCallback(async () => {
    setError(null);
    const music = getMusic();
    if (!music) {
      setIsAppleMusicAuthorized(false);
      return;
    }
    if (modeRef.current === "full") {
      // 未再生のまま stop() で例外を出すことがあるため、失敗は無視する
      tryFn(() => music.stop());
      resetPlayback();
    }
    const unauthorized = await music
      .unauthorize()
      .catch((error: unknown) => new AppleMusicUnauthorizeError({ cause: error }));
    if (unauthorized instanceof Error) {
      setError(unauthorized);
      return;
    }
    setIsAppleMusicAuthorized(false);
  }, [getMusic, modeRef, resetPlayback, setError]);

  return {
    isAppleMusicAuthorized,
    isAuthorizingAppleMusic,
    setIsAppleMusicAuthorized,
    setIsAuthorizingAppleMusic,
    getMusic,
    bindMusicKitEvents,
    preloadAppleMusic,
    authorizeAppleMusic,
    unauthorizeAppleMusic,
  };
}
