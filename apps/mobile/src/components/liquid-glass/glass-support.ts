import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";

export function canUseLiquidGlass(): boolean {
  if (Platform.OS !== "ios") {
    return false;
  }
  return isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
}

let reduceTransparency = false;
let initialized = false;
const listeners = new Set<() => void>();
let nativeSubscription: ReturnType<typeof AccessibilityInfo.addEventListener> | null = null;

function notifyReduceTransparency(value: boolean) {
  if (reduceTransparency === value) {
    return;
  }
  reduceTransparency = value;
  for (const listener of listeners) {
    listener();
  }
}

function subscribeReduceTransparency(listener: () => void) {
  listeners.add(listener);
  if (!nativeSubscription) {
    nativeSubscription = AccessibilityInfo.addEventListener(
      "reduceTransparencyChanged",
      notifyReduceTransparency,
    );
    if (!initialized) {
      initialized = true;
      void AccessibilityInfo.isReduceTransparencyEnabled()
        .then(notifyReduceTransparency)
        .catch(() => {});
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && nativeSubscription) {
      nativeSubscription.remove();
      nativeSubscription = null;
      initialized = false;
    }
  };
}

function getReduceTransparencySnapshot(): boolean {
  return reduceTransparency;
}

export function useReduceTransparency(): boolean {
  return useSyncExternalStore(
    subscribeReduceTransparency,
    getReduceTransparencySnapshot,
    getReduceTransparencySnapshot,
  );
}
