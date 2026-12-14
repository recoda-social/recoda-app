// ショットの区切り（フレーム、30fps）。構成は ~/video-playbook.md の §8（v4 モバイル実機型）に沿う。
// BGM を当てるときは、各ショットの始まりをベースの立ち上がりの約 0.03 秒前（1 フレーム前）へずらす。
export const FPS = 30;
export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;

const sec = (s: number): number => Math.round(s * FPS);

export type Shot = { from: number; duration: number };
type ShotName = "hook" | "compose" | "searching" | "lockup";

export const SHOTS: Record<ShotName, Shot> = {
  /** Hook：端末の上端を斜め下から見上げる。再生中の曲だけにピントが合う。 */
  hook: { from: 0, duration: sec(2.6) },
  /** 入力：以前の初期角度から横軸で奥へ倒し（v4 見下ろし角）、130 字の末尾を打ち切って送信後 0.8 秒でカット。 */
  compose: { from: sec(2.6), duration: sec(5.9) },
  /** 進行中→結果：音符が流れ、結果カードが中央に着地したあと、本番と同じアートワーク起点の円トランジションで感想画面へ連続移行する。 */
  searching: { from: sec(8.5), duration: sec(8.8) },
  /** 締め：黒地にモノクロのロックアップ。ぼかさずに即座に出して 3.7 秒（全長の 17.6%）止める。 */
  lockup: { from: sec(17.3), duration: sec(3.7) },
};

export const TOTAL_FRAMES = SHOTS.lockup.from + SHOTS.lockup.duration;
