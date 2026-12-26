import { STORAGE_KEYS } from "app-core/storage";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import type { AudioPlayer } from "expo-audio";
import { useEffect, useEffectEvent, useState } from "react";
import { mobileStorage } from "@/lib/storage.ts";
import { usePreviewAudio } from "@/providers/PreviewAudioProvider.tsx";

function applyMuted(player: AudioPlayer, muted: boolean) {
  player.muted = muted;
}

/**
 * リールで、いま見ている感想の曲の試聴を流す。流れ終わったら onEnded を呼ぶ（web の ReelAudio と同じ）。
 * 消音は web と同じキーで覚えておく。リールを開いたら、チャットの試聴は止めて音を重ねない。
 */
export function useReelAudio(previewUrl: string | null, onEnded: () => void) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [muted, setMuted] = useState(() => mobileStorage.getItem(STORAGE_KEYS.reelMuted) === "1");
  const { stop: stopPreview } = usePreviewAudio().actions;

  // 開いたときに 1 度だけ止める。
  const stopPreviewOnOpen = useEffectEvent(() => stopPreview());
  useEffect(() => {
    stopPreviewOnOpen();
  }, []);

  useEffect(() => {
    if (!previewUrl) {
      player.pause();
      return;
    }
    player.replace({ uri: previewUrl });
    player.play();
  }, [player, previewUrl]);

  useEffect(() => {
    applyMuted(player, muted);
  }, [player, muted]);

  const handleEnded = useEffectEvent(onEnded);
  useEffect(() => {
    if (status.didJustFinish) {
      handleEnded();
    }
  }, [status.didJustFinish]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mobileStorage.setItem(STORAGE_KEYS.reelMuted, next ? "1" : "0");
  };

  return { muted, toggleMute };
}
