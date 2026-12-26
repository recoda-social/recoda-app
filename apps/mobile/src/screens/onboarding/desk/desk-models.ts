import { Mesh } from "three/webgpu";
import type { Object3D } from "three/webgpu";
import { addCdPlasticShadow, addCdShadowReceivers } from "./cd-shadow.ts";
import type { LoadedModel } from "./glb.ts";
import type { DeskModelKind } from "./materials.ts";
import { buildShadowProxies, mergeStaticMeshes, meshParts, setBounds } from "./merge-static.ts";
import { PEN_CAP_PARTS } from "./pen-action.ts";
import { FRONT_ORDER, REAR_ORDER, splitCdPlastic } from "./plastic-layers.ts";

/** 読み込んだモデルを、机に置いて描く形に整える（描く順、影、描く回数を減らすまとめ）。 */

const NONE: ReadonlySet<string> = new Set();
/** ノートの、形を曲げてめくるページ。 */
const NOTEBOOK_PAGES: ReadonlySet<string> = new Set([
  "Page_01",
  "Page_02",
  "Page_03",
  "Page_04",
  "Page_05",
  "Page_06",
]);

/** 物ごとに、別々に動かす部品の名前（この部品はまとめずに残す）。 */
const ANIMATED_PARTS: Record<DeskModelKind, ReadonlySet<string>> = {
  cd: NONE,
  memo: NONE,
  headphone: NONE,
  pen: new Set(PEN_CAP_PARTS),
  cassette: new Set(["Reel_Left", "Tape_LeftPack", "Reel_Right", "Tape_RightPack"]),
  notebook: new Set(["Cover_Front", "Ribbon_Bookmark", ...NOTEBOOK_PAGES]),
};

/** 動かない部品をまとめ、影を描くための形を作る。 */
export function prepareDeskModel(kind: DeskModelKind, model: LoadedModel): void {
  if (kind === "cassette") {
    orderCassetteParts(model);
  }
  const animated = ANIMATED_PARTS[kind];
  const bent = kind === "notebook" ? NOTEBOOK_PAGES : NONE;
  if (kind !== "memo") {
    mergeStaticMeshes(model.root, animated, bent);
  }
  if (kind === "cd") {
    // 影を受ける面は樹脂の上に重ねるので、樹脂を分けた後に作る（three.js は、同じ順の物を、先に作った物から描く）
    splitCdPlastic(model.root);
    addCdShadowReceivers(model.root);
  }
  buildShadowProxies(model.root, animated, bent);
  if (kind === "cd") {
    addCdPlasticShadow(model.root);
  }
  model.root.traverse((object) => {
    const geometry = meshParts(object)?.geometry;
    if (geometry && !geometry.boundingSphere) {
      setBounds(geometry);
    }
  });
}

/**
 * 素通しの樹脂（透明な窓と、薄いスリップシート）と印刷は影を落とさない。机が暗くなるだけで、本物でもほとんど影にならない。
 * 曇った樹脂は、材質の網点（maskShadowNode）で透け具合に合わせた薄い影を落とす。
 * 継ぎ目と、中のリール・テープ・金具は、そのまま影を落とす（殻を透かして、中の部品の影が見える）。
 */
const CLEAR_CASSETTE_MATERIALS: ReadonlySet<string> = new Set([
  "CAS_PolycarbonateClear",
  "CAS_SlipSheet",
  "CAS_ShellMarkings",
]);

/** カセットの殻は、見本と同じ順に重ねて描く（奥の殻 → 中身 → 手前の殻 → 印刷）。 */
function cassetteRenderOrder(nodeName: string, materialName: string): number {
  if (nodeName === "Shell_Front") {
    if (materialName === "CAS_ShellMarkings") {
      return 9;
    }
    return materialName === "CAS_PolycarbonateFrosted" ? FRONT_ORDER.front : REAR_ORDER.front;
  }
  if (nodeName === "Shell_Back") {
    return materialName === "CAS_PolycarbonateFrosted" ? FRONT_ORDER.back : REAR_ORDER.back;
  }
  return nodeName.startsWith("SlipSheet") ? 3 : 1;
}

/** カセットの殻の、描く順と影を決める。 */
function orderCassetteParts(model: LoadedModel): void {
  for (const [nodeName, part] of model.parts) {
    part.traverse((object: Object3D) => {
      if (object instanceof Mesh) {
        object.renderOrder = cassetteRenderOrder(nodeName, object.name);
        object.castShadow = !CLEAR_CASSETTE_MATERIALS.has(object.name);
      }
    });
  }
}
