import { createBlindCdSfx } from "app-core/blind-cd";
import type { BlindCdSurface } from "app-core/blind-cd";
import { createMemoryStorage } from "app-core/storage";
import { tryFn } from "errore";

export type { BlindCdSurface };

function configureIosAudioSession(): void {
  if (typeof navigator === "undefined") {
    return;
  }
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  const session = nav.audioSession;
  if (session && session.type !== "playback") {
    tryFn(() => {
      session.type = "playback";
    });
  }
}

const webStorage =
  typeof window === "undefined"
    ? createMemoryStorage()
    : {
        getItem: (key: string) => window.localStorage.getItem(key),
        setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
        removeItem: (key: string) => window.localStorage.removeItem(key),
      };

export const blindCdSfx = createBlindCdSfx({
  createAudioContext: () => {
    if (typeof window === "undefined" || typeof window.AudioContext !== "function") {
      return null;
    }
    return new window.AudioContext();
  },
  storage: webStorage,
  onBeforeAudio: configureIosAudioSession,
});
