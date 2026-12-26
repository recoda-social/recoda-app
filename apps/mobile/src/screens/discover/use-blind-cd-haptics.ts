import type { BlindCdSurface } from "app-core/blind-cd";
import { tryFn } from "errore";
import { usePatternComposer, useRealtimeComposer } from "react-native-pulsar";
import type { Pattern } from "react-native-pulsar";

const SURFACE_HAPTIC_PROFILE: Record<
  BlindCdSurface,
  { minAmp: number; maxAmp: number; baseFreq: number; spanFreq: number }
> = {
  kraft: { minAmp: 0.14, maxAmp: 0.52, baseFreq: 0.28, spanFreq: 0.32 },
  sheet: { minAmp: 0.08, maxAmp: 0.34, baseFreq: 0.48, spanFreq: 0.28 },
  plastic: { minAmp: 0.04, maxAmp: 0.18, baseFreq: 0.72, spanFreq: 0.2 },
};

const SEAL_DETACH_PATTERN: Pattern = {
  discretePattern: [
    { time: 0, amplitude: 0.32, frequency: 0.55 },
    { time: 0.032, amplitude: 0.42, frequency: 0.65 },
    { time: 0.068, amplitude: 0.55, frequency: 0.75 },
    { time: 0.105, amplitude: 0.68, frequency: 0.85 },
    { time: 0.155, amplitude: 0.92, frequency: 0.96 },
  ],
  continuousPattern: {
    amplitude: [
      { time: 0, value: 0.25 },
      { time: 0.12, value: 0.5 },
      { time: 0.18, value: 0 },
    ],
    frequency: [
      { time: 0, value: 0.45 },
      { time: 0.14, value: 0.85 },
      { time: 0.18, value: 0.9 },
    ],
  },
};

export function useBlindCdHaptics() {
  const realtime = useRealtimeComposer();
  const detachPattern = usePatternComposer(SEAL_DETACH_PATTERN);

  const updateSurfaceFriction = (speedNormalized: number, surface: BlindCdSurface) => {
    const clamped = Math.max(0, Math.min(1, speedNormalized));
    if (clamped <= 0.03) {
      tryFn(() => realtime.stop());
      return;
    }
    const profile = SURFACE_HAPTIC_PROFILE[surface];
    const amplitude = profile.minAmp + clamped * (profile.maxAmp - profile.minAmp);
    const frequency = profile.baseFreq + clamped * profile.spanFreq;
    tryFn(() => realtime.set(amplitude, frequency));
  };

  const triggerSealMicroSnap = (speedNormalized: number) => {
    const clamped = Math.max(0.15, Math.min(1, speedNormalized));
    tryFn(() => realtime.playDiscrete(0.32 + clamped * 0.45, 0.55 + clamped * 0.35));
  };

  const playSealDetach = () => {
    tryFn(() => realtime.stop());
    tryFn(() => detachPattern.play());
  };

  const stopAll = () => {
    tryFn(() => realtime.stop());
    tryFn(() => detachPattern.stop());
  };

  return {
    updateSurfaceFriction,
    triggerSealMicroSnap,
    playSealDetach,
    stopAll,
  };
}
