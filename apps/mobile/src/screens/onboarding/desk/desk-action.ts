/** 机の物を指でタップしたときの動き（notebook-action.ts・pen-action.ts・cassette-action.ts）。 */
export type DeskAction = {
  tap: () => void;
  /** 初めの姿へ戻す（リセットのボタン）。 */
  reset: () => void;
  /** 初めの姿から変わっているか。 */
  changed: () => boolean;
  /** dt 秒すすめる。まだ動いていれば true。 */
  step: (dt: number) => boolean;
};
