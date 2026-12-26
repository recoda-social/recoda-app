import {
  createWorkletRuntime,
  isBundleModeEnabled,
  scheduleOnRN,
  scheduleOnRuntimeWithId,
} from "react-native-worklets";
import type { WorkletRuntime } from "react-native-worklets";
import {
  cancelAnimationFrame as cancelDisplayFrame,
  installWebGPU,
  requestAnimationFrame as requestDisplayFrame,
} from "react-native-webgpu";
import { createDeskScene } from "./desk-scene.ts";
import type { DeskSetup, DeskView } from "./desk-scene.ts";
import { deskScenes } from "./desk-scenes.ts";
import type { GlbSource } from "./glb.ts";
import type { DeskModelKind } from "./materials.ts";

/**
 * オンボーディングの机の 3D（three.js の描画、cannon-es の物理、モデルの組み立て）を、JS スレッドとは別の
 * worklet のスレッド（机のスレッド）で動かす。JS スレッドが React の更新やほかの画面の準備で忙しくても机は止まらず、
 * 机の重いフレームも、文字やボタンの反応を止めない。
 *
 * - worklets の Bundle Mode（babel.config.js・metro.config.js）で、机のスレッドがアプリのバンドルを読み込み、
 *   desk-scene.ts とその import（three.js・cannon-es）を、そのスレッドで動かす。
 * - React Native・Skia・Expo は机のスレッドでは使えないので、.glb の読み込みと画像の展開、環境マップを描くのは
 *   JS スレッドで行い（glb-source.ts・studio-environment.ts）、出来た画素とバイト列を机のスレッドへ写す。
 * - 指の動きは UI スレッドから机のスレッドへ直接送る（JS スレッドを通らない。DeskScene.tsx の sendDeskInput）。
 * - Bundle Mode が効いていないとき（テストなど）は、同じ関数を JS スレッドでそのまま呼ぶ（今までどおり JS スレッドで動く）。
 *
 * 机のスレッドで動く関数は worklet（"worklet" の指示）にする。worklet の中から使う机のモジュールは、
 * babel.config.js の importForwarding で、机のスレッドでも読み込む。
 */

/** 机のスレッドで動かせるか（worklets の Bundle Mode が効いているか）。アプリが動いている間は変わらない。 */
export const DESK_ON_THREAD: boolean = isBundleModeEnabled();

/** 指の操作と、場面への知らせ。resize のときは x と y に幅と高さを入れる。 */
export type DeskInputKind =
  | "grab"
  | "drag"
  | "release"
  | "tap"
  | "reset"
  | "retreat"
  | "restore"
  | "resize"
  | "dispose";

declare global {
  /**
   * 机の場面へ、指の操作を渡す（机のスレッドに置く）。UI スレッドの worklet は、机のモジュールを読み込まずに
   * これだけを呼ぶ（UI スレッドに three.js を読み込ませない）。
   */
  var __deskInput: ((id: number, kind: DeskInputKind, x: number, y: number) => void) | undefined;
}

/** 机のスレッドを作った直後に、そのスレッドで 1 度だけ動かす。 */
function prepareDeskThread(): void {
  "worklet";
  // navigator.gpu・GPU の定数・WebGPU のクラスを、このスレッドにも置く（three.js の WebGPURenderer が使う）
  installWebGPU();
  // three.js は self.GPUShaderStage と、self.requestAnimationFrame（setAnimationLoop）を読む。
  // React Native の JS スレッドと同じく、self をグローバルそのものにする
  if (!("self" in globalThis)) {
    Reflect.set(globalThis, "self", globalThis);
  }
  // このスレッドの requestAnimationFrame は 16 ms ごとに見るだけなので、画面のフレームに合わせるものに替える
  Reflect.set(globalThis, "requestAnimationFrame", requestDisplayFrame);
  Reflect.set(globalThis, "cancelAnimationFrame", cancelDisplayFrame);
  globalThis.__deskInput = handleDeskInput;
}

/** 机の場面へ、指の操作と知らせを渡す（机のスレッドで動く）。 */
function handleDeskInput(id: number, kind: DeskInputKind, x: number, y: number): void {
  "worklet";
  const entry = deskScenes.get(id);
  if (!entry) {
    return;
  }
  const { scene, feedback } = entry;
  switch (kind) {
    case "grab": {
      scene.grab(x, y);
      return;
    }
    // 持ち上げたときと、タップで物が動いたときに、JS スレッドで軽く振動させる
    case "drag": {
      if (scene.drag(x, y) && feedback) {
        scheduleOnRN(feedback);
      }
      return;
    }
    case "tap": {
      if (scene.tap(x, y) && feedback) {
        scheduleOnRN(feedback);
      }
      return;
    }
    case "release": {
      scene.release();
      return;
    }
    case "reset": {
      scene.reset();
      return;
    }
    case "retreat": {
      scene.setRetreat(true, x);
      return;
    }
    case "restore": {
      scene.setRetreat(false, x);
      return;
    }
    case "resize": {
      scene.resize({ width: x, height: y });
      return;
    }
    case "dispose": {
      scene.dispose();
      deskScenes.delete(id);
      return;
    }
  }
}

/** 机のスレッドで場面を作り、準備を始める。onTrace は JS スレッドの関数。 */
function prepareOnThread(id: number, setup: DeskSetup): void {
  "worklet";
  // JS スレッドのときにも同じ入口を使う（prepareDeskThread は机のスレッドでしか動かない）
  globalThis.__deskInput ??= handleDeskInput;
  const { onTrace } = setup;
  const scene = createDeskScene({
    ...setup,
    onTrace: (message) => scheduleOnRN(onTrace, message),
  });
  deskScenes.set(id, { scene, feedback: null });
}

/** 机のスレッドの場面を、画面につなぐ。view の関数と feedback は JS スレッドの関数で、机のスレッドからは scheduleOnRN で呼ぶ。 */
function attachOnThread(id: number, view: DeskView, feedback: () => void): void {
  "worklet";
  const entry = deskScenes.get(id);
  if (!entry) {
    return;
  }
  const { onStatus, onSettled, onChanged } = view;
  entry.feedback = feedback;
  entry.scene.attach({
    context: view.context,
    reducedMotion: view.reducedMotion,
    onStatus: (status) => scheduleOnRN(onStatus, status),
    onSettled: () => scheduleOnRN(onSettled),
    onChanged: (changed) => scheduleOnRN(onChanged, changed),
  });
}

/** 机のスレッドの場面へ、読み終えた物のモデルを渡す。 */
function provideOnThread(id: number, kind: DeskModelKind, source: GlbSource | null): void {
  "worklet";
  deskScenes.get(id)?.scene.provide(kind, source);
}

let deskRuntime: WorkletRuntime | null = null;

/**
 * 机のスレッドの番号。まだ無ければ作る（アプリが動いている間、1 本だけ作り、作り直さない）。
 * 机のスレッドで動かせないときは null。
 */
export function deskThreadId(): number | null {
  if (!DESK_ON_THREAD) {
    return null;
  }
  deskRuntime ??= createWorkletRuntime({ name: "onboarding-desk", initializer: prepareDeskThread });
  return deskRuntime.runtimeId;
}

/** 机の場面を作り、準備を始める（机のスレッドで動かせれば、そこで。無理なら JS スレッドで）。 */
export function prepareDesk(id: number, setup: DeskSetup): void {
  const threadId = deskThreadId();
  if (threadId === null) {
    prepareOnThread(id, setup);
  } else {
    scheduleOnRuntimeWithId(threadId, prepareOnThread, id, setup);
  }
}

/** 机の場面を、画面につなぐ。feedback は、持ち上げたときと、タップで物が動いたときに呼ぶ（振動）。 */
export function attachDesk(id: number, view: DeskView, feedback: () => void): void {
  const threadId = deskThreadId();
  if (threadId === null) {
    attachOnThread(id, view, feedback);
  } else {
    scheduleOnRuntimeWithId(threadId, attachOnThread, id, view, feedback);
  }
}

/** 机の場面へ、読み終えた物のモデルを渡す。 */
export function provideDesk(id: number, kind: DeskModelKind, source: GlbSource | null): void {
  const threadId = deskThreadId();
  if (threadId === null) {
    provideOnThread(id, kind, source);
  } else {
    scheduleOnRuntimeWithId(threadId, provideOnThread, id, kind, source);
  }
}
