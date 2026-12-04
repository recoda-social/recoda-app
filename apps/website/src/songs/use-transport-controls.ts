import { tryFn } from "errore";
import { PreviewPlaybackError } from "./playback-errors";
import { useCallback } from "react";
import type { RefObject } from "react";
import type { AppleSong, MusicKitInstance } from "#/lib/musickit";
import type { PlaybackStatus, PlayerMode } from "./preview-player";
import type { PlaybackSetters } from "./use-playback-state";

/**
 * ミニプレイヤーの操作（再生と一時停止の切り替え・シーク・閉じる）を扱う。
 * 今のモードに応じて、試聴の audio と MusicKit のどちらを操作するかを選ぶ。
 */
export function useTransportControls({
  modeRef,
  audioRef,
  activeSong,
  status,
  setters,
  getMusic,
  playFull,
  stopPreviewAudio,
}: {
  modeRef: RefObject<PlayerMode | null>;
  audioRef: RefObject<HTMLAudioElement | null>;
  activeSong: AppleSong | null;
  status: PlaybackStatus;
  setters: PlaybackSetters;
  getMusic: () => MusicKitInstance | null;
  playFull: (song: AppleSong) => Promise<void>;
  stopPreviewAudio: () => void;
}) {
  const { setStatus, setCurrentTime, setPlayingId, setError, resetPlayback } = setters;

  const togglePlayPause = useCallback(() => {
    if (!activeSong || !modeRef.current) {
      return;
    }

    if (modeRef.current === "preview") {
      const audio = audioRef.current;
      if (!audio) {
        return;
      }
      if (status === "playing") {
        audio.pause();
        setPlayingId(null);
        setStatus("paused");
      } else {
        setError(null);
        setPlayingId(activeSong.id);
        setStatus("playing");
        audio.play().catch((error: unknown) => {
          setPlayingId(null);
          setStatus("paused");
          setError(new PreviewPlaybackError({ cause: error }));
        });
      }
      return;
    }

    const music = getMusic();
    if (!music) {
      void playFull(activeSong);
      return;
    }
    if (status === "playing" || music.isPlaying) {
      music.pause();
      setStatus("paused");
    } else {
      setError(null);
      setStatus("loading");
      // クリックイベント内で同期的に play() を呼び、失敗したらキュー再設定でリトライする
      void music
        .play()
        .then(() => {
          setStatus(music.isPlaying ? "playing" : "paused");
        })
        .catch(() => playFull(activeSong));
    }
  }, [
    activeSong,
    audioRef,
    getMusic,
    modeRef,
    playFull,
    setError,
    setPlayingId,
    setStatus,
    status,
  ]);

  const seek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, timeSec);
      setCurrentTime(clamped);

      if (modeRef.current === "preview") {
        if (audioRef.current) {
          audioRef.current.currentTime = clamped;
        }
        return;
      }

      const music = getMusic();
      if (music) {
        void music.seekToTime(clamped).catch(() => {
          // シーク失敗時は再生状態を維持する
        });
      }
    },
    [audioRef, getMusic, modeRef, setCurrentTime],
  );

  const close = useCallback(() => {
    stopPreviewAudio();
    const music = getMusic();
    if (music) {
      // 未再生のまま stop() で例外を出すことがあるため、失敗は無視する
      tryFn(() => music.stop());
    }
    resetPlayback();
    setError(null);
  }, [getMusic, resetPlayback, setError, stopPreviewAudio]);

  return { togglePlayPause, seek, close };
}
