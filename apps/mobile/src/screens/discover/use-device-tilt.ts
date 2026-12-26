import type { BlindCdDeviceAngles } from "app-core/blind-cd-asset";
import { SensorType, useAnimatedReaction, useAnimatedSensor } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const RAD_TO_DEG = 180 / Math.PI;

/**
 * 端末の傾き（姿勢センサーの pitch・roll）を、読み取るたびに JS スレッドへ渡す。
 * Reanimated が画面の向きに合わせて軸を直し、Android の向きも iOS にそろえる。
 * 1 回目の読み取りが届くまでのすべて 0 の値は渡さない。
 */
export function useDeviceTilt(onAngles: (angles: BlindCdDeviceAngles) => void): void {
  const rotation = useAnimatedSensor(SensorType.ROTATION, { interval: 16 });
  useAnimatedReaction(
    () => rotation.sensor.value,
    (value) => {
      if (value.qw === 0 && value.qx === 0 && value.qy === 0 && value.qz === 0) {
        return;
      }
      scheduleOnRN(onAngles, {
        pitchDeg: value.pitch * RAD_TO_DEG,
        rollDeg: value.roll * RAD_TO_DEG,
      });
    },
  );
}
