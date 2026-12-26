import { Group } from "three";
import { describe, expect, it } from "vite-plus/test";
import { createBlindCdTiltState, setBlindCdDeviceAngles, stepBlindCdTilt } from "./stage.ts";

const FRAME = 1 / 60;

function run(
  root: Group,
  tilt: ReturnType<typeof createBlindCdTiltState>,
  sec: number,
  reduced = false,
) {
  for (let t = 0; t < sec; t += FRAME) {
    stepBlindCdTilt(root, tilt, FRAME, reduced);
  }
}

describe("stepBlindCdTilt", () => {
  it("指も端末の傾きもなければ正面で止まり、ひとりでに揺れない", () => {
    const root = new Group();
    const tilt = createBlindCdTiltState();
    run(root, tilt, 3);
    expect(root.rotation.x).toBe(0);
    expect(root.rotation.y).toBe(0);
  });

  it("端末を奥へ倒すと上端が奥へ行き、右へ倒すと右端が奥へ行く（手に持った物と同じ向き）", () => {
    const root = new Group();
    const tilt = createBlindCdTiltState();
    setBlindCdDeviceAngles(tilt, { pitchDeg: 40, rollDeg: 0 });
    run(root, tilt, 0.2);
    // 上端を奥へ倒すと pitch が減り、右端を奥へ倒すと roll が増える
    setBlindCdDeviceAngles(tilt, { pitchDeg: 28, rollDeg: 12 });
    run(root, tilt, 0.3);
    // rotation.x が負なら上端が奥へ、rotation.y が正なら右端が奥へ行く
    expect(root.rotation.x).toBeLessThan(-0.05);
    expect(root.rotation.y).toBeGreaterThan(0.05);
  });

  it("傾けたまま構えていると、その向きを正面とみなし直す", () => {
    const root = new Group();
    const tilt = createBlindCdTiltState();
    setBlindCdDeviceAngles(tilt, { pitchDeg: 40, rollDeg: 0 });
    setBlindCdDeviceAngles(tilt, { pitchDeg: 40, rollDeg: 15 });
    run(root, tilt, 15);
    expect(Math.abs(root.rotation.y)).toBeLessThan(0.01);
  });

  it("角度が急に飛んだら、その向きを構えた向きとして取り直す", () => {
    const root = new Group();
    const tilt = createBlindCdTiltState();
    setBlindCdDeviceAngles(tilt, { pitchDeg: 80, rollDeg: 10 });
    setBlindCdDeviceAngles(tilt, { pitchDeg: 80, rollDeg: 170 });
    run(root, tilt, 0.5);
    expect(root.rotation.y).toBeCloseTo(0, 5);
  });

  it("視差効果を減らす設定では端末の傾きを使わない", () => {
    const root = new Group();
    const tilt = createBlindCdTiltState();
    setBlindCdDeviceAngles(tilt, { pitchDeg: 40, rollDeg: 0 });
    setBlindCdDeviceAngles(tilt, { pitchDeg: 40, rollDeg: 20 });
    run(root, tilt, 0.5, true);
    expect(root.rotation.y).toBe(0);
  });
});
