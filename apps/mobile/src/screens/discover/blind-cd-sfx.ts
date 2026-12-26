import { createBlindCdSfx } from "app-core/blind-cd";
import type { AudioContextLike } from "app-core/blind-cd";
import { tryFn } from "errore";
import { AudioContext, AudioManager } from "react-native-audio-api";
import { mobileStorage } from "@/lib/storage.ts";

let audioSessionConfigured = false;

function configureNativeAudioSession(): void {
  if (audioSessionConfigured) {
    return;
  }
  audioSessionConfigured = true;
  tryFn(() => {
    AudioManager.setSystemOptions({
      ios: {
        category: "playback",
        mode: "default",
        options: ["mixWithOthers"],
        allowHaptics: true,
      },
    });
  });
}

export const mobileBlindCdSfx = createBlindCdSfx({
  createAudioContext: (): AudioContextLike | null => {
    const created = tryFn(() => new AudioContext());
    if (created instanceof Error) {
      return null;
    }
    return {
      get sampleRate() {
        return created.sampleRate;
      },
      get currentTime() {
        return created.currentTime;
      },
      get state() {
        return created.state;
      },
      destination: created.destination,
      resume: async () => {
        await created.resume();
      },
      createBuffer: (channels, length, sampleRate) =>
        created.createBuffer(channels, length, sampleRate),
      createBufferSource: () => created.createBufferSource(),
      createBiquadFilter: () => created.createBiquadFilter(),
      createGain: () => created.createGain(),
    };
  },
  storage: mobileStorage,
  onBeforeAudio: configureNativeAudioSession,
});
