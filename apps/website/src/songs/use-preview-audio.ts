import { tryFn } from "errore";
import { PreviewPlaybackError, PreviewUnavailableError } from "./playback-errors";
import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { AppleSong, MusicKitInstance } from "#/lib/musickit";
import type { PlayerMode } from "./preview-player";
import type { PlaybackSetters } from "./use-playback-state";

/** iOS Safari で <audio> の自動再生ロックを最初のタップで解除するための極小無音 WAV。 */
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

/**
 * 30 秒試聴（<audio>）の再生と停止を扱う。
 * Safari の自動再生制限を避けるため、toggle の中で同期的に audio.play() を呼ぶ。
 */
export function usePreviewAudio({
  modeRef,
  playingId,
  setters,
  getMusic,
}: {
  modeRef: RefObject<PlayerMode | null>;
  playingId: string | null;
  setters: PlaybackSetters;
  getMusic: () => MusicKitInstance | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(false);
  const {
    setActiveSong,
    setStatus,
    setCurrentTime,
    setDuration,
    setPlayingId,
    setError,
    updateMode,
  } = setters;

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const stopPreviewAudio = useCallback(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
    }
    setPlayingId(null);
  }, [setPlayingId]);

  const pauseFullMusic = useCallback(() => {
    const music = getMusic();
    if (!music) {
      return;
    }
    // 未キュー状態での pause は例外を出すことがあるため、失敗は無視する
    tryFn(() => music.pause());
  }, [getMusic]);

  const setMuted = useCallback((muted: boolean) => {
    mutedRef.current = muted;
    if (audioRef.current) {
      audioRef.current.muted = muted;
    }
  }, []);

  /**
   * 最初のユーザー操作（click / touchend）の中で呼び出し、iOS Safari の <audio> 自動再生制限を解除する。
   * すでに実曲の再生中であれば何もしない。
   */
  const unlock = useCallback(() => {
    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio();
      audio.preload = "auto";
      audioRef.current = audio;
    }
    if (!audio.paused && audio.src && audio.src !== SILENT_WAV_DATA_URI) {
      return;
    }
    if (audio.src && audio.src !== SILENT_WAV_DATA_URI) {
      return;
    }
    audio.muted = mutedRef.current;
    audio.src = SILENT_WAV_DATA_URI;
    void audio
      .play()
      .then(() => {
        if (audio.src === SILENT_WAV_DATA_URI) {
          audio.pause();
        }
      })
      .catch(() => undefined);
  }, []);

  const toggle = useCallback(
    (song: AppleSong) => {
      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio();
        audioRef.current = audio;
      }

      if (modeRef.current === "preview" && playingId === song.id) {
        audio.pause();
        setPlayingId(null);
        setStatus("paused");
        return;
      }

      const url = song.attributes.previews?.[0]?.url;
      if (!url) {
        setError(new PreviewUnavailableError({ songId: song.id }));
        return;
      }

      if (modeRef.current === "full") {
        pauseFullMusic();
      }

      audio.src = url;
      audio.muted = mutedRef.current;
      audio.ontimeupdate = () => {
        if (modeRef.current !== "preview") {
          return;
        }
        setCurrentTime(audio.currentTime || 0);
      };
      audio.onloadedmetadata = () => {
        if (modeRef.current !== "preview") {
          return;
        }
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };
      audio.onended = () => {
        if (modeRef.current !== "preview") {
          return;
        }
        setPlayingId(null);
        setStatus("paused");
      };

      setError(null);
      setActiveSong(song);
      updateMode("preview");
      setCurrentTime(0);
      setDuration(30);
      setStatus("playing");
      setPlayingId(song.id);

      audio.play().catch((error: unknown) => {
        setPlayingId(null);
        setStatus("paused");
        setError(new PreviewPlaybackError({ cause: error }));
      });
    },
    [
      modeRef,
      pauseFullMusic,
      playingId,
      setActiveSong,
      setCurrentTime,
      setDuration,
      setError,
      setPlayingId,
      setStatus,
      updateMode,
    ],
  );

  return { audioRef, stopPreviewAudio, toggle, setMuted, unlock };
}
