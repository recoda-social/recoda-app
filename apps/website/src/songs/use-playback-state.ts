import { useCallback, useMemo, useRef, useState } from "react";
import type { AppleSong } from "#/lib/musickit";
import type { PlaybackError } from "./playback-errors";
import type { PlaybackStatus, PlayerMode } from "./preview-player";

/**
 * 試聴とフル再生で共有する再生状態。
 * mode は MusicKit や audio のイベントハンドラから同期的に読むため、state と ref の両方に持つ。
 */
type PlaybackState = {
  activeSong: AppleSong | null;
  mode: PlayerMode | null;
  status: PlaybackStatus;
  currentTime: number;
  duration: number;
  playingId: string | null;
  error: PlaybackError | null;
};

/** 再生状態を書き換える関数。どれも参照が変わらないので、依存配列に入れても再計算は起きない。 */
export type PlaybackSetters = {
  setActiveSong: (song: AppleSong | null) => void;
  setStatus: (status: PlaybackStatus) => void;
  setCurrentTime: (timeSec: number) => void;
  setDuration: (durationSec: number) => void;
  setPlayingId: (id: string | null) => void;
  setError: (error: PlaybackError | null) => void;
  updateMode: (mode: PlayerMode | null) => void;
  /** 曲・モード・状態・時間を初期値に戻す。error は触らない。 */
  resetPlayback: () => void;
};

export function mapPlaybackState(state: number | undefined): PlaybackStatus {
  const states = window.MusicKit?.PlaybackStates;
  if (state === undefined) {
    return "idle";
  }
  if (states) {
    if (state === states.playing) {
      return "playing";
    }
    if (state === states.loading || state === states.waiting || state === states.stalled) {
      return "loading";
    }
    if (state === states.paused) {
      return "paused";
    }
    if (state === states.stopped || state === states.ended || state === states.completed) {
      return "paused";
    }
    return "idle";
  }
  // PlaybackStates 定数が取れない場合のフォールバック（v3 の数値定義）
  if (state === 2) {
    return "playing";
  }
  if (state === 1 || state === 8 || state === 9) {
    return "loading";
  }
  if (state === 3 || state === 4 || state === 5 || state === 10) {
    return "paused";
  }
  return "idle";
}

export function usePlaybackState() {
  const modeRef = useRef<PlayerMode | null>(null);

  const [activeSong, setActiveSong] = useState<AppleSong | null>(null);
  const [mode, setMode] = useState<PlayerMode | null>(null);
  const [status, setStatus] = useState<PlaybackStatus>("idle");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [error, setError] = useState<PlaybackError | null>(null);

  const updateMode = useCallback((next: PlayerMode | null) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const resetPlayback = useCallback(() => {
    setActiveSong(null);
    updateMode(null);
    setStatus("idle");
    setCurrentTime(0);
    setDuration(0);
  }, [updateMode]);

  const setters = useMemo<PlaybackSetters>(
    () => ({
      setActiveSong,
      setStatus,
      setCurrentTime,
      setDuration,
      setPlayingId,
      setError,
      updateMode,
      resetPlayback,
    }),
    [updateMode, resetPlayback],
  );

  const playback: PlaybackState = {
    activeSong,
    mode,
    status,
    currentTime,
    duration,
    playingId,
    error,
  };

  return { modeRef, playback, setters };
}
