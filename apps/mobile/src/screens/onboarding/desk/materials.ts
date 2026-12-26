import { dot, mix, positionGeometry, pow, smoothstep, vec3, vec4 } from "three/tsl";
import { Vector3 } from "three/webgpu";
import type { Material, MeshPhysicalNodeMaterial } from "three/webgpu";
import {
  displayNode,
  displayOutput,
  inv,
  noise,
  ownFloat,
  ownVec3,
  viewNdv,
} from "./display-tsl.ts";
import { createCdMetalMaterial, createCdPolycarbonateMaterial } from "./cd-materials.ts";
import {
  tuneCassettePolycarbonate,
  tuneDelrin,
  tuneFelt,
  tuneTapePack,
} from "./cassette-materials.ts";
import { SuedeLightingModel } from "./suede-lighting.ts";

/** 机の 6 つのモデルの材質の割り当てと、ペン・ノート・メモカードの材質。 */

/** 見本の applyLuxuryMatteBlack。細かなビーズ吹きの粒、縦の細い研磨の筋、光の帯の中だけのきらめき。 */
function tuneMatteBlack(material: MeshPhysicalNodeMaterial): Material {
  material.metalness = 0.08;
  material.roughness = 0.44;
  material.clearcoat = 0;
  material.envMapIntensity = 0.36;
  return displayOutput(material, (display, alpha) => {
    const p = positionGeometry;
    const beadFine = noise(p.mul(380.0));
    const brushedLine = noise(vec3(p.x.mul(320.0), p.y.mul(28.0), p.z.mul(320.0)));
    const ndv = viewNdv();
    const lum = dot(display, vec3(0.299, 0.587, 0.114));
    const microGlint = smoothstep(0.68, 0.98, beadFine)
      .mul(smoothstep(0.08, 0.35, lum))
      .mul(0.018);
    const grainMod = mix(0.97, 1.03, brushedLine.mul(0.6).add(beadFine.mul(0.4)));
    const graphiteRim = pow(inv(ndv), 3.8).mul(0.055);
    const rgb = display
      .mul(grainMod)
      .add(vec3(microGlint))
      .add(vec3(0.16, 0.17, 0.2).mul(graphiteRim));
    return vec4(rgb, alpha);
  });
}

/** 見本の applyLinenSheen。斜めから見た布の縁の明るさ。 */
function tuneLinen(material: MeshPhysicalNodeMaterial): Material {
  material.envMapIntensity = 0.28;
  return displayOutput(material, (display, alpha) => {
    const sheen = pow(inv(viewNdv()), 2.5).mul(0.22);
    return vec4(display.add(vec3(0.97, 0.95, 0.9).mul(sheen)), alpha);
  });
}

/** 見本の applyCottonPaperShader。綿の紙の繊維のむらと、斜めから見た縁のやわらかな光。 */
const COTTON_OUTPUT = displayNode((display, alpha) => {
  const p = positionGeometry;
  const grain = noise(p.mul(ownFloat("grainScale")))
    .mul(0.6)
    .add(noise(p.mul(340.0)).mul(0.4));
  const ndv = viewNdv();
  const rgb = display.mul(mix(0.96, 1.04, grain)).add(
    ownVec3("sheenColor")
      .mul(pow(inv(ndv), 2.8))
      .mul(ownFloat("sheenStrength")),
  );
  return vec4(rgb, alpha);
});

/** 紙とシールは同じ式で描き、違う値だけを材質に持たせる（display-tsl.ts の ownFloat）。 */
function tuneCottonPaper(material: MeshPhysicalNodeMaterial, isSeal: boolean): Material {
  material.envMapIntensity = 0.18;
  material.outputNode = COTTON_OUTPUT;
  material.userData = isSeal
    ? { grainScale: 190, sheenColor: new Vector3(0.98, 0.68, 0.56), sheenStrength: 0.14 }
    : { grainScale: 150, sheenColor: new Vector3(0.97, 0.95, 0.9), sheenStrength: 0.09 };
  return material;
}

export type DeskModelKind = "cd" | "headphone" | "pen" | "cassette" | "notebook" | "memo";

/** 見本どおり、金属は環境の映り込みを強く、それ以外は弱くする。 */
function envByMetal(material: MeshPhysicalNodeMaterial, metal: number, other: number): void {
  material.envMapIntensity = material.metalness > 0.6 ? metal : other;
}

function tuneCd(material: MeshPhysicalNodeMaterial): Material {
  switch (material.name) {
    case "ClearPolycarbonate_IOR1585": {
      return createCdPolycarbonateMaterial();
    }
    case "UnprintedSilverTop_Lacquer": {
      return createCdMetalMaterial(true);
    }
    case "CDDataSide_AluminumDiffraction": {
      return createCdMetalMaterial(false);
    }
    default: {
      return displayOutput(material);
    }
  }
}

function tuneHeadphone(material: MeshPhysicalNodeMaterial): Material {
  envByMetal(material, 1.35, 0.52);
  if (material.name === "HP_OrangeFabricCushion") {
    material.roughness = 0.98;
    material.metalness = 0;
    material.envMapIntensity = 0.26;
    material.setupLightingModel = () => new SuedeLightingModel();
  }
  return displayOutput(material);
}

function tunePen(material: MeshPhysicalNodeMaterial): Material {
  envByMetal(material, 1.85, 0.95);
  if (material.name === "PEN_ConverterTube") {
    material.depthWrite = false;
  }
  if (material.name === "PEN_MatteBlackResin") {
    return tuneMatteBlack(material);
  }
  return displayOutput(material);
}

function tuneCassette(material: MeshPhysicalNodeMaterial): Material {
  envByMetal(material, 1.6, 0.92);
  switch (material.name) {
    case "CAS_PolycarbonateClear": {
      return tuneCassettePolycarbonate(material, false);
    }
    case "CAS_PolycarbonateFrosted": {
      return tuneCassettePolycarbonate(material, true);
    }
    case "CAS_PolycarbonateSeam": {
      material.depthWrite = true;
      material.transparent = true;
      material.opacity = 0.65;
      material.envMapIntensity = 1.8;
      return displayOutput(material);
    }
    case "CAS_WhiteDelrin": {
      return tuneDelrin(material, false);
    }
    case "CAS_DelrinTeeth": {
      return tuneDelrin(material, true);
    }
    case "CAS_MagneticTapePack": {
      return tuneTapePack(material);
    }
    case "CAS_CharcoalFeltPad": {
      return tuneFelt(material);
    }
    case "CAS_SlipSheet":
    case "CAS_ShellMarkings": {
      material.depthWrite = false;
      return displayOutput(material);
    }
    default: {
      return displayOutput(material);
    }
  }
}

function tuneNotebook(material: MeshPhysicalNodeMaterial): Material {
  material.envMapIntensity = 0.42;
  if (material.name === "NB_CreamLinenCloth") {
    return tuneLinen(material);
  }
  return displayOutput(material);
}

function tuneMemo(material: MeshPhysicalNodeMaterial): Material {
  if (material.name.startsWith("CARD_Cotton")) {
    return tuneCottonPaper(material, false);
  }
  if (material.name === "SEAL_CoralWashi") {
    return tuneCottonPaper(material, true);
  }
  return displayOutput(material);
}

const TUNERS: Record<DeskModelKind, (material: MeshPhysicalNodeMaterial) => Material> = {
  cd: tuneCd,
  headphone: tuneHeadphone,
  pen: tunePen,
  cassette: tuneCassette,
  notebook: tuneNotebook,
  memo: tuneMemo,
};

/**
 * 机に並べる 6 つのモデルの材質を、名前ごとに見本の HTML と同じにする。
 * 見本が onBeforeCompile で差し込む GLSL は、同じ式を TSL で書き、同じ場所（出力の直前・光の計算）に入れる。
 */
export function deskMaterialTuner(
  kind: DeskModelKind,
): (material: MeshPhysicalNodeMaterial) => Material {
  return TUNERS[kind];
}

/**
 * 自前のシェーダーに差し替える材質（tune で MeshBasicNodeMaterial にするもの）。
 * glb のテクスチャを使わないので、読み込むときに展開しない。
 */
const REPLACED_MATERIALS: Record<DeskModelKind, ReadonlySet<string>> = {
  cd: new Set([
    "ClearPolycarbonate_IOR1585",
    "UnprintedSilverTop_Lacquer",
    "CDDataSide_AluminumDiffraction",
  ]),
  headphone: new Set(),
  pen: new Set(),
  cassette: new Set(),
  notebook: new Set(),
  memo: new Set(),
};

export function deskReplacedMaterials(kind: DeskModelKind): ReadonlySet<string> {
  return REPLACED_MATERIALS[kind];
}
