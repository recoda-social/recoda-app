import { useMemo } from "react";
import type { ReactNode } from "react";
import type { AppleSong } from "#/lib/musickit";
import { createCompoundContext } from "compound";
import { useAppleMusicConnection } from "./use-apple-music-connection";
import { useFullPlayback } from "./use-full-playback";
import { usePlaybackState } from "./use-playback-state";
import { usePreviewAudio } from "./use-preview-audio";
import { useTransportControls } from "./use-transport-controls";
import type { PlaybackError } from "./playback-errors";

export type PlayerMode = "preview" | "full";
export type PlaybackStatus = "idle" | "loading" | "playing" | "paused";

type PreviewPlayerContextValue = {
  state: {
    activeSong: AppleSong | null;
    mode: PlayerMode | null;
    status: PlaybackStatus;
    currentTime: number;
    duration: number;
    /** プレビュー再生中の曲 ID（PreviewToggle 用） */
    playingId: string | null;
    isAppleMusicAuthorized: boolean;
    isAuthorizingAppleMusic: boolean;
    error: PlaybackError | null;
  };
  actions: {
    toggle: (song: AppleSong) => void;
    playFull: (song: AppleSong) => Promise<void>;
    togglePlayPause: () => void;
    seek: (timeSec: number) => void;
    close: () => void;
    setMuted: (muted: boolean) => void;
    unlock: () => void;
    preloadAppleMusic: () => void;
    authorizeAppleMusic: () => Promise<boolean>;
    unauthorizeAppleMusic: () => Promise<void>;
  };
  meta: Record<string, never>;
};

const EMPTY_META: Record<string, never> = {};

const [PreviewPlayerContext, usePreviewPlayer] = createCompoundContext<PreviewPlayerContextValue>(
  "usePreviewPlayer は PreviewPlayerProvider の中で使う",
);

export { usePreviewPlayer };

/**
 * 30 秒試聴（<audio>）と Apple Music フル再生（MusicKit JS）を統合管理する。
 * 試聴は Safari の自動再生制限を避けるため同期的に audio.play() を呼ぶ。
 * 片方を再生するときはもう片方を止めて音が重ならないようにする。
 * 状態とロジックは関心ごとに use-*.ts の hook に分け、ここでは context の値を組み立てるだけにする。
 */
export function PreviewPlayerProvider({ children }: { children: ReactNode }) {
  const { modeRef, playback, setters } = usePlaybackState();
  const connection = useAppleMusicConnection({ modeRef, setters });
  const { getMusic } = connection;
  const { audioRef, stopPreviewAudio, toggle, setMuted, unlock } = usePreviewAudio({
    modeRef,
    playingId: playback.playingId,
    setters,
    getMusic,
  });
  const playFull = useFullPlayback({
    setters,
    stopPreviewAudio,
    bindMusicKitEvents: connection.bindMusicKitEvents,
    setIsAppleMusicAuthorized: connection.setIsAppleMusicAuthorized,
    setIsAuthorizingAppleMusic: connection.setIsAuthorizingAppleMusic,
  });
  const { togglePlayPause, seek, close } = useTransportControls({
    modeRef,
    audioRef,
    activeSong: playback.activeSong,
    status: playback.status,
    setters,
    getMusic,
    playFull,
    stopPreviewAudio,
  });
  const { preloadAppleMusic, authorizeAppleMusic, unauthorizeAppleMusic } = connection;

  const actions = useMemo(
    () => ({
      toggle,
      playFull,
      togglePlayPause,
      seek,
      close,
      setMuted,
      unlock,
      preloadAppleMusic,
      authorizeAppleMusic,
      unauthorizeAppleMusic,
    }),
    [
      toggle,
      playFull,
      togglePlayPause,
      seek,
      close,
      setMuted,
      unlock,
      preloadAppleMusic,
      authorizeAppleMusic,
      unauthorizeAppleMusic,
    ],
  );

  return (
    <PreviewPlayerContext
      value={{
        state: {
          activeSong: playback.activeSong,
          mode: playback.mode,
          status: playback.status,
          currentTime: playback.currentTime,
          duration: playback.duration,
          playingId: playback.playingId,
          isAppleMusicAuthorized: connection.isAppleMusicAuthorized,
          isAuthorizingAppleMusic: connection.isAuthorizingAppleMusic,
          error: playback.error,
        },
        actions,
        meta: EMPTY_META,
      }}
    >
      {children}
    </PreviewPlayerContext>
  );
}
