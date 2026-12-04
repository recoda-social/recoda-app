import { useCallback } from "react";
import { findSongIdByIsrc, getLoadedMusicKit, getMusicKit } from "#/lib/musickit";
import type { AppleSong, MusicKitInstance } from "#/lib/musickit";
import {
  AppleMusicAuthorizeError,
  FullPlaybackError,
  GestureRequiredError,
  NotInCatalogError,
} from "./playback-errors";
import type { PlaybackError } from "./playback-errors";
import { mapPlaybackState } from "./use-playback-state";
import type { PlaybackSetters } from "./use-playback-state";

/** 再生の失敗が、ユーザー操作なしの再生をブラウザに拒まれたためかを判定する。 */
function isNotAllowedError(error: Error): boolean {
  const cause = error.cause ?? error;
  return cause instanceof DOMException
    ? cause.name === "NotAllowedError"
    : cause instanceof Error && /NotAllowed|autoplay|user gesture/i.test(cause.message);
}

type FullPlaybackDeps = {
  setters: PlaybackSetters;
  stopPreviewAudio: () => void;
  bindMusicKitEvents: (music: MusicKitInstance) => void;
  setIsAppleMusicAuthorized: (authorized: boolean) => void;
  setIsAuthorizingAppleMusic: (authorizing: boolean) => void;
};

/** 曲をキューに入れて再生する。止まったままなら play() も呼ぶ。 */
async function queueSong(music: MusicKitInstance, id: string, startPlaying: boolean) {
  const queued = await music
    .setQueue({ song: id, startPlaying })
    .catch((error: unknown) => new FullPlaybackError({ cause: error }));
  if (queued instanceof Error) {
    return queued;
  }
  if (music.isPlaying || mapPlaybackState(music.playbackState) === "playing") {
    return undefined;
  }
  const played = await music
    .play()
    .catch((error: unknown) => new FullPlaybackError({ cause: error }));
  return played instanceof Error ? played : undefined;
}

/**
 * 曲をキューに入れる。日本のカタログで再生できない曲は、ISRC で利用者のストアフロントから探し直す。
 */
async function queueSongWithFallback(
  music: MusicKitInstance,
  song: AppleSong,
  startPlaying: boolean,
) {
  const queued = await queueSong(music, song.id, startPlaying);
  const isrc = song.attributes.isrc;
  if (!(queued instanceof Error) || !isrc || !music.storefrontId || music.storefrontId === "jp") {
    return queued;
  }
  const altId = await findSongIdByIsrc(music, isrc);
  if (altId instanceof Error || !altId) {
    return queued;
  }
  return queueSong(music, altId, startPlaying);
}

/**
 * 未連携なら Apple Music と連携する。連携できたら true を返す。
 */
async function ensureAuthorized(
  music: MusicKitInstance,
  { setIsAppleMusicAuthorized, setIsAuthorizingAppleMusic }: FullPlaybackDeps,
) {
  setIsAuthorizingAppleMusic(true);
  const authorized = await music
    .authorize()
    .catch((error: unknown) => new AppleMusicAuthorizeError({ cause: error }));
  setIsAuthorizingAppleMusic(false);
  if (authorized instanceof Error) {
    return authorized;
  }
  setIsAppleMusicAuthorized(Boolean(music.isAuthorized));
  return Boolean(music.isAuthorized);
}

/**
 * Apple Music のフル再生（MusicKit JS）を始める。未連携なら連携してから再生する。
 */
async function startFullPlayback(song: AppleSong, deps: FullPlaybackDeps) {
  const { setters, stopPreviewAudio, bindMusicKitEvents } = deps;
  const { setActiveSong, setStatus, setCurrentTime, setDuration, setError, updateMode } = setters;
  stopPreviewAudio();
  setError(null);
  setActiveSong(song);
  updateMode("full");
  setCurrentTime(0);
  setDuration(song.attributes.durationInMillis ? song.attributes.durationInMillis / 1000 : 0);
  setStatus("loading");

  const fail = (error: PlaybackError) => {
    setStatus("paused");
    setError(isNotAllowedError(error) ? new GestureRequiredError({ cause: error }) : error);
  };

  // Safari でユーザージェスチャーを維持するため、初期化済みなら同期的に呼び出す
  const music = getLoadedMusicKit() ?? (await getMusicKit());
  if (music instanceof Error) {
    fail(music);
    return;
  }
  bindMusicKitEvents(music);

  let justAuthorized = false;
  if (!music.isAuthorized) {
    const authorized = await ensureAuthorized(music, deps);
    if (authorized instanceof Error) {
      fail(authorized);
      return;
    }
    if (!authorized) {
      updateMode("preview");
      setStatus("paused");
      return;
    }
    justAuthorized = true;
  }

  const queued = await queueSongWithFallback(music, song, !justAuthorized);
  if (queued instanceof Error) {
    fail(queued);
    return;
  }

  if (music.queueIsEmpty || music.queue?.items?.length === 0) {
    setStatus("paused");
    setError(new NotInCatalogError({ songId: song.id }));
    return;
  }

  const nextStatus = music.isPlaying ? "playing" : mapPlaybackState(music.playbackState);
  setStatus(nextStatus === "loading" || nextStatus === "idle" ? "paused" : nextStatus);
  if (typeof music.currentPlaybackDuration === "number" && music.currentPlaybackDuration > 0) {
    setDuration(music.currentPlaybackDuration);
  }
}

/** startFullPlayback を、描画をまたいで同じ関数として返す。 */
export function useFullPlayback({
  setters,
  stopPreviewAudio,
  bindMusicKitEvents,
  setIsAppleMusicAuthorized,
  setIsAuthorizingAppleMusic,
}: FullPlaybackDeps) {
  return useCallback(
    (song: AppleSong) =>
      startFullPlayback(song, {
        setters,
        stopPreviewAudio,
        bindMusicKitEvents,
        setIsAppleMusicAuthorized,
        setIsAuthorizingAppleMusic,
      }),
    [
      setters,
      stopPreviewAudio,
      bindMusicKitEvents,
      setIsAppleMusicAuthorized,
      setIsAuthorizingAppleMusic,
    ],
  );
}
