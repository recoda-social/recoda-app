import cassetteTape from "../../../../assets/onboarding/models/cassette-tape.glb";
import creamNotebook from "../../../../assets/onboarding/models/cream-notebook.glb";
import fountainPen from "../../../../assets/onboarding/models/fountain-pen.glb";
import memoCard from "../../../../assets/onboarding/models/memo-card.glb";
import minimalHeadphone from "../../../../assets/onboarding/models/minimal-headphone.glb";
import unprintedSilverCd from "../../../../assets/onboarding/models/unprinted-silver-cd.glb";
import type { DeskModelKind } from "./materials.ts";

/**
 * 机の 6 つの物のモデル（Metro に同梱した .glb のアセットの番号）。JS スレッドだけが使う
 * （ファイルを読むのは JS スレッドで、机の worklet のスレッドは読み終えた中身を受け取る）。
 */
export const DESK_ASSETS: Record<DeskModelKind, number> = {
  cd: unprintedSilverCd,
  headphone: minimalHeadphone,
  memo: memoCard,
  pen: fountainPen,
  cassette: cassetteTape,
  notebook: creamNotebook,
};
