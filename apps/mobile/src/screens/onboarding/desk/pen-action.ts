import { Group } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import type { DeskAction } from "./desk-action.ts";
import { clamp01, easeInOutCubic, easeOutCubic } from "./easing.ts";
import type { LoadedModel } from "./glb.ts";

/** キャップとして一緒に外れる部品。 */
export const PEN_CAP_PARTS: ReadonlyArray<string> = ["Pen_Cap", "Pen_CapBand", "Pen_Clip"];
const CAP_DURATION = 1.1;
/** 抜いたキャップを置く位置（モデルの単位。ペンの軸が y）。 */
const CAP_PULL = 0.66;
const CAP_THREAD_RISE = 0.03;
const CAP_SIDE = -0.05;

export type PenHooks = {
  /** キャップのずれ（モデルの座標）。本体に付いているあいだ、当たりの形を合わせる。 */
  onCapMove: (delta: readonly [number, number, number]) => void;
  /** 抜き終えた。キャップ（入れ物）を、本体とは別の物として机に置く。 */
  detach: (cap: Group) => void;
  /** 別の物になったキャップを、本体の抜いた位置まで戻してほしい。戻ったら reattach を呼ぶ。 */
  requestReturn: () => void;
};

export type PenAction = DeskAction & {
  /** 戻ってきたキャップを本体に付け直し、ねじ込む。 */
  reattach: (cap: Group) => void;
  /** 抜いた位置のキャップの入れ物（中身は空）。戻すときの行き先。 */
  anchor: Group;
};

/** from の中身を、to の中へ移す（add は元の親から外すので、並びの写しを順にたどる）。 */
function moveChildren(from: Object3D, to: Object3D): void {
  for (const part of from.children.slice()) {
    to.add(part);
  }
}

/**
 * キャップを外す・戻す。ねじ込み式のキャップなので、まず 1 回転ひねって緩め（ねじの分だけ浮く）、
 * それから軸に沿って抜き、少し横にずらして置く。抜いたキャップは本体とは別の物になり、別々に動かせる。
 * もう一度タップすると（本体でもキャップでも）、キャップが本体へ戻り、逆の順でねじ込む。
 */
export function createPenAction(model: LoadedModel, hooks: PenHooks): PenAction | null {
  const cap = new Group();
  model.root.add(cap);
  for (const name of PEN_CAP_PARTS) {
    const part = model.parts.get(name);
    if (!part) {
      return null;
    }
    // 元の置き場所を保ったまま、キャップの入れ物へ移す
    cap.attach(part);
  }
  let progress = 0;
  let target = 0;
  let state: "attached" | "detached" | "returning" = "attached";

  const apply = () => {
    const twist = easeInOutCubic(clamp01(progress / 0.45));
    const pull = easeOutCubic(clamp01((progress - 0.45) / 0.55));
    const x = CAP_SIDE * pull;
    const y = CAP_THREAD_RISE * twist + CAP_PULL * pull;
    cap.rotation.y = Math.PI * 2 * twist;
    cap.rotation.z = -0.05 * pull;
    cap.position.set(x, y, 0);
    hooks.onCapMove([x, y, 0]);
  };

  const recap = () => {
    if (state === "detached") {
      state = "returning";
      target = 0;
      hooks.requestReturn();
    } else if (state === "attached") {
      target = 0;
    }
  };

  return {
    tap() {
      if (state !== "attached") {
        recap();
        return;
      }
      target = 1 - target;
    },
    reset: recap,
    changed() {
      return state !== "attached" || target !== 0 || progress !== 0;
    },
    anchor: cap,
    reattach(returned) {
      // 戻ってきた入れ物の中身を、本体のキャップの入れ物へ戻す（抜いた位置から、ねじ込み始める）
      moveChildren(returned, cap);
      returned.removeFromParent();
      state = "attached";
      progress = 1;
      target = 0;
      apply();
    },
    step(dt) {
      if (state !== "attached" || progress === target) {
        return false;
      }
      const delta = dt / CAP_DURATION;
      progress =
        target > progress ? Math.min(target, progress + delta) : Math.max(target, progress - delta);
      apply();
      if (progress === 1 && target === 1) {
        // 抜き終えた。キャップを別の物にする（中身を移した入れ物を渡す）
        state = "detached";
        const loose = new Group();
        moveChildren(cap, loose);
        loose.position.copy(cap.position);
        loose.quaternion.copy(cap.quaternion);
        loose.scale.copy(cap.scale);
        cap.parent?.add(loose);
        loose.updateMatrixWorld(true);
        hooks.detach(loose);
      }
      return true;
    },
  };
}
