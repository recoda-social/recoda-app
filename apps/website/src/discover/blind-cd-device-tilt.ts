import type { BlindCdDeviceAngles } from "app-core/blind-cd-asset";

type OrientationPermissionRequester = { requestPermission: () => Promise<PermissionState> };

/** iOS Safari の DeviceOrientationEvent だけが持つ、許可を求める関数があるか。 */
function canRequestPermission(
  ctor: typeof DeviceOrientationEvent,
): ctor is typeof DeviceOrientationEvent & OrientationPermissionRequester {
  return "requestPermission" in ctor && typeof ctor.requestPermission === "function";
}

let permissionRequested = false;

/**
 * 端末の傾きを読む許可を求める。iOS Safari は、タップの処理の中で許可を求めないと deviceorientation を届けない。
 * ほかのブラウザは許可がいらないので、何もしない。拒まれても傾きを使わないだけなので、結果は見ない。
 */
export function requestDeviceTiltPermission(): void {
  if (permissionRequested || typeof DeviceOrientationEvent === "undefined") {
    return;
  }
  permissionRequested = true;
  if (canRequestPermission(DeviceOrientationEvent)) {
    void DeviceOrientationEvent.requestPermission().catch(() => "denied");
  }
}

/**
 * 端末の軸の傾き（beta・gamma、度）を、画面の向き（angle、度）に合わせて画面の軸の傾きに直す。
 * angle は画面を反時計回りに回した角度で、縦持ちなら 0。
 */
function toScreenTilt(beta: number, gamma: number, angleDeg: number): BlindCdDeviceAngles {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { pitchDeg: beta * cos - gamma * sin, rollDeg: beta * sin + gamma * cos };
}

function screenAngleDeg(): number {
  return screen.orientation === undefined ? 0 : screen.orientation.angle;
}

/** 端末の傾きが変わるたびに、画面の軸の傾きを渡す。読み取れないときは null を渡す。 */
export function subscribeDeviceTilt(
  onAngles: (angles: BlindCdDeviceAngles | null) => void,
): () => void {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
    return () => {};
  }
  const handle = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) {
      onAngles(null);
      return;
    }
    onAngles(toScreenTilt(e.beta, e.gamma, screenAngleDeg()));
  };
  window.addEventListener("deviceorientation", handle);
  return () => {
    window.removeEventListener("deviceorientation", handle);
    onAngles(null);
  };
}
