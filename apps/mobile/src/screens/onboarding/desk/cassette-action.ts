import type { DeskAction } from "./desk-action.ts";
import { clamp01 } from "./easing.ts";
import type { LoadedModel } from "./glb.ts";

/** テープを送る速さの最大（モデルの単位/秒）と、1 回のタップで回す時間。 */
const TAPE_SPEED = 2.2;
const PLAY_DURATION = 1.8;
/** テープの巻きの外側の半径（モデルの単位）。 */
const LEFT_PACK_RADIUS = 0.224;
const RIGHT_PACK_RADIUS = 0.162;

/** 左右それぞれの、一緒に回る部品（リールとテープの巻き）と、巻きの半径。 */
const REELS = [
  { names: ["Reel_Left", "Tape_LeftPack"], radius: LEFT_PACK_RADIUS },
  { names: ["Reel_Right", "Tape_RightPack"], radius: RIGHT_PACK_RADIUS },
];

/**
 * リールを回す。テープは一定の速さで左から右へ送られるので、巻きの小さい右のリールのほうが速く回る。
 * どちらのリールも、表から見て反時計回りに回る。
 */
export function createCassetteAction({ parts }: LoadedModel): DeskAction | null {
  const spools = REELS.flatMap(({ names, radius }) =>
    names.flatMap((name) => {
      const part = parts.get(name);
      return part ? [{ part, radius }] : [];
    }),
  );
  if (spools.length < 4) {
    return null;
  }
  let remaining = 0;
  let elapsed = 0;

  return {
    tap() {
      // 回っている途中のタップは、回す時間を延ばす
      elapsed = remaining > 0 ? Math.min(elapsed, PLAY_DURATION * 0.3) : 0;
      remaining = PLAY_DURATION - elapsed;
    },
    // リールの向きは、回したあとも初めと見分けがつかないので、戻さない
    reset() {},
    changed: () => false,
    step(dt) {
      if (remaining <= 0) {
        return false;
      }
      elapsed += dt;
      remaining -= dt;
      // 立ち上がりと止まりを滑らかにする（sin² の形）
      const speed = TAPE_SPEED * Math.sin(Math.PI * clamp01(elapsed / PLAY_DURATION)) ** 2;
      for (const { part, radius } of spools) {
        part.rotation.z += (speed / radius) * dt;
      }
      return true;
    },
  };
}
