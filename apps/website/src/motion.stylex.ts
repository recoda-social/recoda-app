import { defineConsts } from "@stylexjs/stylex";

export const motion = defineConsts({
  easeOut: "cubic-bezier(0.23, 1, 0.32, 1)",
  // 画面の中で場所を移るもの（セグメントの選択の背景など）に使う。
  easeInOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  easeDrawer: "cubic-bezier(0.32, 0.72, 0, 1)",
  // 少し行き過ぎて戻る。貼られるステッカーのような、まれに見る出現にだけ使う（easings.net の easeOutBack）。
  easeOutBack: "cubic-bezier(0.34, 1.56, 0.64, 1)",
});
