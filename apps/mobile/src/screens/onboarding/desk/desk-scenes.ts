import type { DeskScene } from "./desk-scene.ts";

/** 机のスレッドで動いている場面と、触れた手ごたえ（振動）を JS スレッドで起こす関数（画面につなぐまでは null）。 */
export type DeskSceneEntry = { scene: DeskScene; feedback: (() => void) | null };

/**
 * 机のスレッド（Bundle Mode が効いていなければ JS スレッド）で動いている場面。場面を作るたびに番号を振る。
 * desk-thread.ts の worklet から import して使う。worklet が import したモジュールは、そのスレッドで 1 つだけ読み込まれるので、
 * この Map はスレッドごとに 1 つだけある（worklet の中に書いた変数は、呼ぶたびに写されるので、ここに置く）。
 */
export const deskScenes = new Map<number, DeskSceneEntry>();
