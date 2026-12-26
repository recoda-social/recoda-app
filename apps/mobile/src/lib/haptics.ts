import { tryFn } from "errore";
import { Presets, Settings } from "react-native-pulsar";

/**
 * Pulsar は Debug ビルドとシミュレーターで、振動を音でも鳴らす。アプリでは振動だけにするため、起動時に音を切る。
 */
export function muteHapticSound() {
  tryFn(() => Settings.enableSound(false));
}

export const haptics = {
  selection: () => {
    tryFn(() => Presets.System.selection());
  },
  impactLight: () => {
    tryFn(() => Presets.System.impactLight());
  },
  impactMedium: () => {
    tryFn(() => Presets.System.impactMedium());
  },
  success: () => {
    tryFn(() => Presets.System.notificationSuccess());
  },
  error: () => {
    tryFn(() => Presets.System.notificationError());
  },
};
