import {
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  faceDirection,
  float,
  length,
  max,
  mix,
  modelWorldMatrix,
  normalLocal,
  normalView,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  refract,
  screenUV,
  select,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { AdditiveBlending, Color, DoubleSide, MeshBasicNodeMaterial, Vector3 } from "three/webgpu";
import type { Node } from "three/webgpu";
import { PREMIUM_CD_CASE_DIMS } from "./blind-cd-asset/case-geometry.ts";
import type {
  BlindCdCaseMaterialSet,
  BlindCdCaseMaterialsInput,
} from "./blind-cd-asset/shaders.ts";

type FloatNode = Node<"float">;
type Vec2Node = Node<"vec2">;
type Vec3Node = Node<"vec3">;

const { WELL_X, CD_R_HOLE, CD_R_STEP, CD_R_CLAMP, CD_R_STACK, CD_R_MIRROR, CD_R_PROG, CD_R_OUTER } =
  PREMIUM_CD_CASE_DIMS;

/** sRGB の値を線形の値に直す（sRGB の EOTF）。 */
function srgbToLinear(color: Vec3Node): Vec3Node {
  const safe = max(color, vec3(0.0));
  const low = safe.div(12.92);
  const high = pow(safe.add(0.055).div(1.055), vec3(2.4));
  return mix(low, high, step(vec3(0.04045), safe));
}

/** 線形の値を sRGB に直す（オフスクリーン RenderTarget や sRGB テクスチャを GLSL と同じ空間で扱うため）。 */
function linearToSrgb(color: Vec3Node): Vec3Node {
  const safe = max(color, vec3(0.0));
  const low = safe.mul(12.92);
  const high = pow(safe, vec3(1.0 / 2.4))
    .mul(1.055)
    .sub(0.055);
  return mix(low, high, step(vec3(0.0031308), safe));
}

function spectralRGB(wl: FloatNode): Vec3Node {
  const r1 = exp(pow(wl.sub(615.0).div(62.0), 2.0).negate()).mul(1.05);
  const r2 = exp(pow(wl.sub(418.0).div(28.0), 2.0).negate()).mul(0.42);
  const g = exp(pow(wl.sub(540.0).div(56.0), 2.0).negate()).mul(1.02);
  const b = exp(pow(wl.sub(462.0).div(48.0), 2.0).negate()).mul(1.05);
  const vis = smoothstep(375.0, 415.0, wl).mul(float(1.0).sub(smoothstep(665.0, 715.0, wl)));
  return clamp(vec3(r1.add(r2), g, b).mul(vis), 0.0, 1.0);
}

function evalGrating(
  lightDir: Vec3Node,
  viewDir: Vec3Node,
  normal: Vec3Node,
  tangent: Vec3Node,
  radDir: Vec3Node,
  pitMask: FloatNode,
  rainbowAmp: FloatNode,
  intensity: number,
): Vec3Node {
  const halfDir = normalize(lightDir.add(viewDir));
  const ndl = max(dot(normal, lightDir), 0.0);
  const ndh = max(dot(normal, halfDir), 0.0);
  const tdh = dot(tangent, halfDir);
  const tdh2 = tdh.mul(tdh);
  const grooveAlign = exp(tdh2.negate().div(0.018));
  const wideFan = exp(tdh2.negate().div(0.075));
  const sinSum = abs(dot(radDir, lightDir).add(dot(radDir, viewDir)));
  const diffCol = spectralRGB(sinSum.mul(800.0))
    .mul(1.12)
    .add(spectralRGB(sinSum.mul(533.0)).mul(0.52))
    .add(spectralRGB(sinSum.mul(1600.0)).mul(0.88));
  const anisoSpec = pow(max(float(1.0).sub(abs(tdh)), 0.0), 22.0)
    .mul(pow(ndh, 3.8))
    .mul(0.9);
  const mirrorSpec = pow(ndh, 130.0).mul(1.1);
  const specTerm = vec3(0.96, 0.97, 1.0).mul(mirrorSpec.add(anisoSpec.mul(pitMask)));
  const iridTerm = diffCol
    .mul(grooveAlign.mul(0.7).add(wideFan.mul(0.35)))
    .mul(pitMask)
    .mul(rainbowAmp);
  return specTerm.add(iridTerm).mul(ndl.mul(0.7).add(0.3)).mul(intensity);
}

function tabShadow(uvNode: Vec2Node, tcX: number, tcY: number, off: Vec2Node): FloatNode {
  const d = uvNode.sub(vec2(tcX, tcY).add(off)).div(vec2(0.055, 0.025));
  return smoothstep(1.3, 0.1, dot(d, d));
}

function worldNormalSigned(): Vec3Node {
  return normalize(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz).mul(faceDirection);
}

function viewDirNode(): Vec3Node {
  return normalize(cameraPosition.sub(positionWorld));
}

type ClearPolyGlassOpts = {
  tirStrength?: number;
  flatAlpha?: number;
  edgeAlpha?: number;
  specBoost?: number;
  tint?: number;
  tintStrength?: number;
  darkInkEdge?: number;
};

/**
 * PremiumCDCase の光学シェーダー群（8 種）の WebGPURenderer 用 TSL 実装。
 * blind-cd-asset-glsl.ts の GLSL と同じ数式で透明ポリカーボネート屈折・厚み FBO・CD 回折を描く。
 */
export function createTslCaseMaterials(input: BlindCdCaseMaterialsInput): BlindCdCaseMaterialSet {
  const uIsLight = uniform(input.isLightStudio ? 1.0 : 0.0);
  const uUseCdRefract = uniform(1.0);
  const uUseLidRefract = uniform(1.0);
  const uLight1 = uniform(new Vector3(0.45, 0.64, 0.68).normalize());
  const uLight2 = uniform(new Vector3(-0.62, 0.36, 0.68).normalize());
  const uLight3 = uniform(new Vector3(0.18, -0.74, 0.64).normalize());

  // 1. FrontLid 厚み FBO 用（AdditiveBlending、生データをそのまま出力）
  const lidThicknessMat = new MeshBasicNodeMaterial();
  lidThicknessMat.side = DoubleSide;
  lidThicknessMat.transparent = true;
  lidThicknessMat.depthTest = true;
  lidThicknessMat.depthWrite = false;
  lidThicknessMat.blending = AdditiveBlending;
  lidThicknessMat.toneMapped = false;
  {
    const N = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz);
    const V = viewDirNode();
    const ndv = abs(dot(N, V));
    const pathLen = clamp(float(0.12).div(max(ndv, 0.14)), 0.08, 0.72);
    const grazing = pow(float(1.0).sub(ndv), 2.2).mul(0.42);
    lidThicknessMat.colorNode = vec4(pathLen.mul(0.4), float(0.16), grazing, float(1.0));
  }

  // 2. 3-Zone Crystal Polycarbonate Glass (Case BaseShell & DiscTray)
  function createClearPolyGlassMat(opts: ClearPolyGlassOpts = {}): MeshBasicNodeMaterial {
    const tirStrength = opts.tirStrength ?? 1.0;
    const flatAlpha = opts.flatAlpha ?? 0.06;
    const edgeAlpha = opts.edgeAlpha ?? 0.72;
    const specBoost = opts.specBoost ?? 1.2;
    const tintColor = new Color(opts.tint ?? 0xe8_ed_f5);
    const tintVec = vec3(tintColor.r, tintColor.g, tintColor.b);
    const tintStrength = opts.tintStrength ?? 0.0;
    const darkInkEdge = opts.darkInkEdge ?? 0.8;

    const N = worldNormalSigned();
    const V = viewDirNode();
    const ndv = clamp(dot(N, V), 0.0, 1.0);

    const isCurvedOrWall = float(1.0).sub(smoothstep(0.86, 0.96, abs(normalize(normalLocal).z)));
    const fresnel = float(0.051).add(pow(float(1.0).sub(ndv), 3.6).mul(0.949));

    const tirBand = smoothstep(0.56, 0.34, ndv)
      .mul(smoothstep(0.06, 0.26, ndv))
      .mul(tirStrength)
      .mul(isCurvedOrWall);
    const rimSilver = smoothstep(0.28, 0.03, ndv).mul(isCurvedOrWall);

    const H1 = normalize(uLight1.add(V));
    const H2 = normalize(uLight2.add(V));
    const H3 = normalize(uLight3.add(V));
    const R = reflect(V.negate(), N);

    const spec1 = pow(max(dot(N, H1), 0.0), 140.0).mul(1.25 * specBoost);
    const spec2 = pow(max(dot(N, H2), 0.0), 65.0).mul(0.75 * specBoost);
    const spec3 = pow(max(dot(N, H3), 0.0), 55.0).mul(0.5 * specBoost);
    const boxTop = smoothstep(0.55, 0.9, dot(R, normalize(vec3(0.18, 0.82, 0.54)))).mul(
      0.52 * specBoost,
    );
    const boxSide = smoothstep(0.62, 0.92, dot(R, normalize(vec3(-0.76, 0.28, 0.58)))).mul(
      0.42 * specBoost,
    );
    const specAll = clamp(spec1.add(spec2).add(spec3).add(boxTop).add(boxSide), 0.0, 1.4);

    const coolGrad = dot(N, normalize(vec3(-0.35, 0.65, 0.65)))
      .mul(0.5)
      .add(0.5);
    const lightBase = mix(vec3(0.76, 0.79, 0.84), vec3(0.95, 0.97, 0.99), coolGrad);
    const darkBase = mix(vec3(0.28, 0.34, 0.42), vec3(0.74, 0.82, 0.92), fresnel);

    let colLight = mix(
      lightBase,
      vec3(0.2, 0.23, 0.28),
      clamp(tirBand.mul(0.78 * darkInkEdge), 0.0, 0.82),
    );
    colLight = mix(colLight, vec3(0.84, 0.87, 0.91), rimSilver.mul(0.62));
    colLight = mix(colLight, vec3(1.0), clamp(specAll.mul(0.85), 0.0, 1.0));

    const colDark = mix(
      darkBase,
      vec3(0.86, 0.93, 1.0),
      clamp(tirBand.add(rimSilver).mul(0.6), 0.0, 0.82),
    ).add(vec3(1.0).mul(specAll.mul(0.75)));

    let finalCol = mix(colDark, colLight, uIsLight);
    if (tintStrength > 0.01) {
      finalCol = mix(
        finalCol,
        tintVec.mul(coolGrad.mul(0.55).add(0.45)).add(vec3(specAll.mul(0.6))),
        tintStrength * 0.75,
      );
    }

    const flatFresnelCol = mix(vec3(0.75, 0.82, 0.9), vec3(0.96, 0.98, 1.0), uIsLight);
    finalCol = mix(finalCol, flatFresnelCol, float(1.0).sub(isCurvedOrWall).mul(fresnel).mul(0.65));

    const flatGrazingAlpha = float(flatAlpha).add(fresnel.mul(0.2));
    const wallAlpha = mix(
      float(flatAlpha + 0.06),
      float(edgeAlpha),
      clamp(tirBand.mul(0.85).add(rimSilver.mul(0.42)), 0.0, 0.82),
    );
    const alphaTir = mix(flatGrazingAlpha, wallAlpha, isCurvedOrWall);
    const finalAlpha = clamp(
      max(alphaTir, clamp(specAll.mul(0.78), 0.0, 0.9)).add(tintStrength * 0.38),
      flatAlpha,
      0.84,
    );

    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.side = DoubleSide;
    mat.toneMapped = false;
    mat.colorNode = vec4(srgbToLinear(finalCol), finalAlpha);
    return mat;
  }

  // 3. CD Clear Polycarbonate Refraction + Translucent Plastic Shadow
  function createCDPolyRefractMat(isEdge: boolean): MeshBasicNodeMaterial {
    const N = worldNormalSigned();
    const V = viewDirNode();
    const VN = normalize(normalView).mul(faceDirection);
    const ndv = clamp(dot(N, V), 0.0, 1.0);

    const rel = isEdge ? vec2(positionLocal.x.sub(WELL_X), positionLocal.y) : positionLocal.xy;
    const r = length(rel);
    const radDir = rel.div(max(r, 1e-4));

    const isWall = isEdge
      ? float(1.0)
      : float(1.0).sub(smoothstep(0.86, 0.96, abs(normalize(normalLocal).z)));
    const fresnel = float(0.051).add(pow(float(1.0).sub(ndv), 3.6).mul(0.949));

    const tirBand = smoothstep(0.56, 0.32, ndv)
      .mul(smoothstep(0.06, 0.24, ndv))
      .mul(isWall);
    const rimSilver = smoothstep(0.28, 0.03, ndv).mul(isWall);

    const lOff = normalize(uLight1.xy.add(vec2(0.001, 0.001)))
      .negate()
      .mul(0.014);
    const rSh = length(rel.sub(lOff));
    const shHole = exp(pow(rSh.sub(CD_R_HOLE + 0.012).div(0.022), 2.0).negate()).mul(0.24);
    const shStep = exp(pow(rSh.sub(CD_R_STEP).div(0.014), 2.0).negate()).mul(0.14);
    const shStack = exp(pow(rSh.sub(CD_R_STACK).div(0.018), 2.0).negate()).mul(0.22);
    const shOuter = exp(pow(rSh.sub(CD_R_OUTER - 0.012).div(0.024), 2.0).negate()).mul(0.22);
    const rLit = length(rel.add(lOff.mul(0.85)));
    const causticStack = exp(pow(rLit.sub(CD_R_STACK).div(0.011), 2.0).negate()).mul(0.2);
    const causticOuter = exp(pow(rLit.sub(CD_R_OUTER - 0.008).div(0.014), 2.0).negate()).mul(0.18);
    const plasticShadow = clamp(shHole.add(shStep).add(shStack).add(shOuter), 0.0, 0.34);

    const H1 = normalize(uLight1.add(V));
    const H2 = normalize(uLight2.add(V));
    const R = reflect(V.negate(), N);
    const spec1 = pow(max(dot(N, H1), 0.0), 180.0).mul(select(isWall.greaterThan(0.5), 1.45, 0.72));
    const spec2 = pow(max(dot(N, H2), 0.0), 85.0).mul(select(isWall.greaterThan(0.5), 0.75, 0.3));
    const softbox = smoothstep(0.76, 0.95, dot(R, normalize(vec3(0.24, 0.72, 0.65)))).mul(
      select(isWall.greaterThan(0.5), 0.42, 0.18),
    );
    const specAll = clamp(
      spec1.add(spec2).add(softbox).add(causticStack).add(causticOuter),
      0.0,
      1.5,
    );

    let fallbackCol = mix(vec3(0.32, 0.38, 0.46), vec3(0.86, 0.89, 0.93), uIsLight).mul(
      float(1.0).sub(plasticShadow.mul(0.55)),
    );
    fallbackCol = mix(fallbackCol, vec3(0.2, 0.23, 0.28), tirBand.mul(0.65).mul(uIsLight));
    fallbackCol = mix(fallbackCol, vec3(0.88, 0.92, 0.96), rimSilver.mul(0.55));
    fallbackCol = fallbackCol.add(vec3(1.0).mul(specAll.mul(0.8)));
    const fallbackAlpha = clamp(
      max(
        float(0.05).add(plasticShadow.mul(0.65)).add(fresnel.mul(0.2)),
        tirBand.mul(0.65).add(rimSilver.mul(0.38)),
      ),
      0.04,
      0.82,
    );

    const refrDir = refract(vec3(0.0, 0.0, -1.0), VN, float(1.0 / 1.585));
    const ringLens = exp(pow(r.sub(CD_R_STACK).div(0.016), 2.0).negate())
      .mul(0.85)
      .add(exp(pow(r.sub(CD_R_HOLE).div(0.018), 2.0).negate()).mul(1.1))
      .add(exp(pow(r.sub(CD_R_OUTER).div(0.022), 2.0).negate()).mul(1.05));
    const bendAmp = select(
      isWall.greaterThan(0.5),
      float(0.0135),
      float(0.0028).add(ringLens.mul(0.0065)),
    );
    const disp = select(
      isWall.greaterThan(0.5).or(ringLens.greaterThan(0.25)),
      float(0.08),
      float(0.015),
    );

    const offRaw = VN.xy
      .mul(0.58)
      .add(refrDir.xy.mul(0.42))
      .add(radDir.mul(ringLens).mul(0.35))
      .mul(bendAmp);
    // WebGPU の screenUV は上端が 0 なので、Y オフセットの符号を反転して WebGL と向きを揃える
    const off = vec2(offRaw.x, offRaw.y.negate());

    const uvR = clamp(screenUV.add(off.mul(float(1.0).sub(disp))), vec2(0.001), vec2(0.999));
    const uvG = clamp(screenUV.add(off), vec2(0.001), vec2(0.999));
    const uvB = clamp(screenUV.add(off.mul(float(1.0).add(disp))), vec2(0.001), vec2(0.999));

    const bgSampleG = texture(input.cdBgMap, uvG);
    const bgAlpha = bgSampleG.a;
    const refrLinear = vec3(
      texture(input.cdBgMap, uvR).r,
      bgSampleG.g,
      texture(input.cdBgMap, uvB).b,
    );
    let refrCol = linearToSrgb(refrLinear);

    const polyTint = mix(
      vec3(0.94, 0.96, 0.99),
      vec3(0.89, 0.93, 0.98),
      clamp(isWall.mul(0.7).add(ringLens.mul(0.5)), 0.0, 1.0),
    );
    refrCol = refrCol.mul(polyTint);
    refrCol = refrCol.mul(
      mix(vec3(1.0), vec3(0.74, 0.78, 0.85), plasticShadow.mul(uIsLight.mul(0.45).add(0.55))),
    );

    const refrLight = mix(
      mix(refrCol, vec3(0.22, 0.25, 0.31), tirBand.mul(0.62)),
      vec3(0.92, 0.95, 0.99),
      rimSilver.mul(0.48).add(float(1.0).sub(isWall).mul(fresnel).mul(0.32)),
    );
    const refrDark = mix(
      refrCol,
      vec3(0.84, 0.92, 1.0),
      tirBand.mul(0.35).add(rimSilver.mul(0.48)),
    );
    const refrFinal = mix(refrDark, refrLight, uIsLight).add(vec3(1.0).mul(specAll.mul(0.85)));

    const bgMix = smoothstep(0.05, 0.35, bgAlpha);
    const refrBlendedCol = mix(fallbackCol, refrFinal, bgMix);
    const refrBlendedAlpha = clamp(max(bgAlpha, fallbackAlpha), 0.0, 1.0);

    const outCol = select(uUseCdRefract.greaterThan(0.5), refrBlendedCol, fallbackCol);
    const outAlpha = select(uUseCdRefract.greaterThan(0.5), refrBlendedAlpha, fallbackAlpha);

    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.side = DoubleSide;
    mat.toneMapped = false;
    mat.colorNode = vec4(srgbToLinear(outCol), outAlpha);
    return mat;
  }

  // 4. Tray Floor Translucent Plastic Cast Shadow + Caustic Ring
  const trayCdShadowMat = new MeshBasicNodeMaterial();
  trayCdShadowMat.transparent = true;
  trayCdShadowMat.depthWrite = false;
  trayCdShadowMat.side = DoubleSide;
  trayCdShadowMat.toneMapped = false;
  {
    const shPos = positionLocal.xy.add(normalize(uLight1.xy.add(vec2(0.001, 0.001))).mul(0.024));
    const r = length(shPos);

    const hubBand = smoothstep(CD_R_HOLE - 0.01, CD_R_HOLE + 0.03, r).mul(
      float(1.0).sub(smoothstep(CD_R_CLAMP - 0.02, CD_R_CLAMP + 0.04, r)),
    );
    const stackRingSh = exp(pow(r.sub(CD_R_STACK).div(0.022), 2.0).negate()).mul(0.65);
    const outerRimSh = exp(pow(r.sub(CD_R_OUTER - 0.015).div(0.048), 2.0).negate()).mul(0.85);
    const discUnderAO = smoothstep(CD_R_CLAMP, CD_R_CLAMP + 0.08, r)
      .mul(float(1.0).sub(smoothstep(CD_R_OUTER - 0.02, CD_R_OUTER + 0.05, r)))
      .mul(0.28);

    const shadowAlpha = clamp(
      hubBand
        .mul(0.24)
        .add(stackRingSh.mul(0.34))
        .add(outerRimSh.mul(0.32))
        .add(discUnderAO)
        .mul(uIsLight.mul(0.55).add(0.45)),
      0.0,
      0.36,
    );
    const caustic = exp(pow(r.sub(CD_R_OUTER - 0.055).div(0.018), 2.0).negate())
      .mul(0.14)
      .mul(uIsLight);
    const col = mix(
      vec3(0.08, 0.11, 0.16),
      vec3(0.95, 0.98, 1.0),
      clamp(caustic.mul(4.5), 0.0, 1.0),
    );
    const finalA = max(shadowAlpha, caustic);
    trayCdShadowMat.colorNode = vec4(srgbToLinear(col), finalA);
  }

  // 5. FrontLid Optical Refraction Shader
  function createFrontLidRefractMat(
    isFlatWindow: boolean,
    refractScale: number,
  ): MeshBasicNodeMaterial {
    const N = worldNormalSigned();
    const V = viewDirNode();
    const VN = normalize(normalView).mul(faceDirection);
    const ndv = clamp(dot(N, V), 0.0, 1.0);

    const H1 = normalize(uLight1.add(V));
    const H2 = normalize(uLight2.add(V));
    const R = reflect(V.negate(), N);
    const specKey = pow(max(dot(N, H1), 0.0), 220.0).mul(isFlatWindow ? 0.62 : 1.35);
    const specFill = pow(max(dot(N, H2), 0.0), 95.0).mul(isFlatWindow ? 0.24 : 0.68);
    const softboxDiag = smoothstep(0.84, 0.96, dot(R, normalize(vec3(0.32, 0.62, 0.72)))).mul(
      isFlatWindow ? 0.14 : 0.3,
    );
    const specSum = specKey.add(specFill).add(softboxDiag);

    const tirDark = isFlatWindow
      ? float(0.0)
      : smoothstep(0.55, 0.32, ndv)
          .mul(smoothstep(0.05, 0.24, ndv))
          .mul(0.42);
    const lidRimBright = isFlatWindow ? float(0.0) : smoothstep(0.26, 0.03, ndv).mul(0.34);

    let backCol = mix(vec3(0.88, 0.91, 0.95), vec3(0.22, 0.25, 0.3), tirDark.mul(uIsLight));
    backCol = mix(backCol, vec3(0.92, 0.95, 0.98), lidRimBright).add(vec3(1.0).mul(specSum));
    const backAlpha = clamp(max(tirDark.mul(0.65), specSum.mul(0.75)).add(0.04), 0.03, 0.78);

    const opticalPath = texture(input.lidThicknessMap, screenUV).r;
    const refrDir = refract(vec3(0.0, 0.0, -1.0), VN, float(1.0 / 1.585));
    const bendAmp = isFlatWindow
      ? float(0.001 * refractScale)
      : float(0.0095).add(opticalPath.mul(0.012)).mul(refractScale);
    const dispSpread = isFlatWindow ? 0.0 : 0.065;

    const offRaw = VN.xy.mul(0.62).add(refrDir.xy.mul(0.45)).mul(bendAmp);
    const off = vec2(offRaw.x, offRaw.y.negate());

    const uvR = clamp(screenUV.add(off.mul(1.0 - dispSpread)), vec2(0.001), vec2(0.999));
    const uvG = clamp(screenUV.add(off), vec2(0.001), vec2(0.999));
    const uvB = clamp(screenUV.add(off.mul(1.0 + dispSpread)), vec2(0.001), vec2(0.999));

    const midSampleG = texture(input.midMap, uvG);
    const bgAlpha = midSampleG.a;
    const refrLinear = vec3(
      texture(input.midMap, uvR).r,
      midSampleG.g,
      texture(input.midMap, uvB).b,
    );
    const refrSrgb = linearToSrgb(refrLinear);

    const refrLight = mix(
      refrSrgb.mul(float(1.0).sub(tirDark.mul(0.68))),
      vec3(0.92, 0.95, 0.98),
      lidRimBright,
    );
    const refrDark = refrSrgb
      .mul(float(1.0).sub(tirDark.mul(0.3)))
      .add(vec3(0.75, 0.86, 0.98).mul(tirDark.mul(0.38).add(lidRimBright.mul(0.45))));
    const refrFinal = mix(refrDark, refrLight, uIsLight).add(vec3(1.0).mul(specSum));

    const bgMix = smoothstep(0.05, 0.35, bgAlpha);
    const refrBlendedCol = mix(backCol, refrFinal, bgMix);
    const refrBlendedAlpha = clamp(max(bgAlpha, backAlpha), 0.0, 1.0);

    const outCol = select(uUseLidRefract.greaterThan(0.5), refrBlendedCol, backCol);
    const outAlpha = select(uUseLidRefract.greaterThan(0.5), refrBlendedAlpha, backAlpha);

    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = !isFlatWindow;
    mat.side = DoubleSide;
    mat.toneMapped = false;
    mat.colorNode = vec4(srgbToLinear(outCol), outAlpha);
    return mat;
  }

  // 6. Dual-Sided Unprinted Shiny-Silver CD Metal Shader
  const cdMetalMat = new MeshBasicNodeMaterial();
  cdMetalMat.side = DoubleSide;
  cdMetalMat.transparent = true;
  cdMetalMat.depthWrite = true;
  cdMetalMat.toneMapped = false;
  {
    const localPos = positionLocal.xy;
    const r = length(localPos);
    const discUv = localPos.div(CD_R_OUTER).mul(0.5).add(0.5);

    const isTop = faceDirection.greaterThan(0.0);
    const N = worldNormalSigned();
    const V = viewDirNode();
    const ndv = clamp(dot(N, V), 0.0, 1.0);

    const worldRight = normalize(modelWorldMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    const worldUp = normalize(modelWorldMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    const lRad = normalize(localPos.add(vec2(1e-5, 1e-5)));
    const lTan = vec2(lRad.y.negate(), lRad.x);
    const Rad = normalize(worldRight.mul(lRad.x).add(worldUp.mul(lRad.y)));
    const T = normalize(worldRight.mul(lTan.x).add(worldUp.mul(lTan.y)));

    const inData = smoothstep(CD_R_MIRROR - 0.005, CD_R_MIRROR + 0.007, r);
    const inLead = smoothstep(CD_R_PROG - 0.007, CD_R_PROG + 0.007, r);
    const pitMask = inData.mul(float(1.0).sub(inLead.mul(0.24)));

    const R = reflect(V.negate(), N);
    const sg = R.y.mul(0.5).add(0.5);
    const envLightBase = mix(
      vec3(0.68, 0.71, 0.75),
      vec3(0.95, 0.96, 0.98),
      smoothstep(0.15, 0.85, sg),
    );
    const envLight = mix(
      envLightBase,
      vec3(0.38, 0.41, 0.46),
      exp(pow(R.y.add(0.14).mul(3.8), 2.0).negate()).mul(0.36),
    );
    const envDark = mix(vec3(0.2, 0.22, 0.26), vec3(0.8, 0.84, 0.9), smoothstep(0.2, 0.85, sg));
    const baseMetal0 = mix(envDark, envLight, uIsLight);

    const clampSatin = mix(vec3(0.56, 0.58, 0.62), vec3(0.74, 0.76, 0.8), smoothstep(0.1, 0.9, sg));
    const topMetal = mix(clampSatin, baseMetal0.mul(vec3(0.99, 0.985, 0.975)), inData);
    const bottomMetal = baseMetal0.mul(
      mix(float(1.06), mix(float(0.92), float(0.98), inLead), inData),
    );
    const grooveRipple = sin(r.mul(520.0))
      .mul(select(isTop, float(0.007), float(0.012)))
      .mul(inData);
    const baseMetal = select(isTop, topMetal, bottomMetal).add(vec3(grooveRipple));

    const rAmp = select(isTop, float(0.34), float(1.05));
    const diff = evalGrating(uLight1, V, N, T, Rad, pitMask, rAmp, 1.0)
      .add(evalGrating(uLight2, V, N, T, Rad, pitMask, rAmp, 0.72))
      .add(evalGrating(uLight3, V, N, T, Rad, pitMask, rAmp, 0.42));
    let col = mix(baseMetal, vec3(0.96, 0.98, 1.0), pow(float(1.0).sub(ndv), 3.2).mul(0.42)).add(
      diff,
    );

    const ringDark = exp(pow(r.sub(CD_R_MIRROR).div(0.0038), 2.0).negate())
      .mul(0.42)
      .add(
        exp(pow(r.sub(CD_R_PROG).div(0.0038), 2.0).negate()).mul(
          select(isTop, float(0.1), float(0.22)),
        ),
      );
    col = col.mul(float(1.0).sub(ringDark));

    const bc = texture(input.matrixMap, vec2(discUv.x, float(1.0).sub(discUv.y)));
    const bcSrgb = linearToSrgb(bc.rgb);
    const colWithBarcode = mix(
      col,
      bcSrgb.mul(uIsLight.mul(0.65).add(0.35)),
      bc.a.mul(float(1.0).sub(inData)).mul(0.92),
    );
    const finalCol = select(isTop, col, colWithBarcode);

    cdMetalMat.colorNode = vec4(srgbToLinear(finalCol), float(1.0));
  }

  // 7. Booklet Front Cover Shader (蓋リム影＆4タブ影)
  const jacketTexNode = texture(input.jacketMap, uv());
  const bookletFrontMat = new MeshBasicNodeMaterial();
  bookletFrontMat.toneMapped = false;
  {
    const uvNode = uv();
    const wN = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz);
    const wR = normalize(modelWorldMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    const wU = normalize(modelWorldMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    const lkXY = vec2(dot(uLight1, wR), dot(uLight1, wU));
    const off = normalize(lkXY.add(vec2(0.001, 0.001)))
      .negate()
      .mul(0.012);

    const shRim = max(
      max(
        smoothstep(0.052, 0.0, float(1.0).sub(uvNode.y)).mul(0.24),
        smoothstep(0.052, 0.0, uvNode.y).mul(0.3),
      ),
      max(
        smoothstep(0.045, 0.0, float(1.0).sub(uvNode.x)).mul(0.24),
        smoothstep(0.062, 0.0, uvNode.x).mul(0.36),
      ),
    );
    const shT = max(
      max(tabShadow(uvNode, 0.28, 0.965, off), tabShadow(uvNode, 0.76, 0.965, off)),
      max(tabShadow(uvNode, 0.28, 0.035, off), tabShadow(uvNode, 0.76, 0.035, off)),
    );
    const dark = clamp(shRim.add(shT.mul(0.42)), 0.0, 0.56);
    const diff = clamp(dot(wN, uLight1), 0.0, 1.0).mul(0.14).add(0.93);
    const art = linearToSrgb(jacketTexNode.rgb);
    const shaded = art
      .mul(float(1.0).sub(dark.mul(0.58)))
      .mul(mix(vec3(1.0), vec3(0.86, 0.9, 0.96), dark.mul(0.3)))
      .mul(diff);
    bookletFrontMat.colorNode = vec4(srgbToLinear(shaded), float(1.0));
  }

  // 8. Obi Right-Edge Subtle Drop Shadow
  const obiShadowMat = new MeshBasicNodeMaterial();
  obiShadowMat.transparent = true;
  obiShadowMat.depthWrite = false;
  obiShadowMat.toneMapped = false;
  {
    const a = smoothstep(1.0, 0.0, uv().x).mul(0.22);
    obiShadowMat.colorNode = vec4(srgbToLinear(vec3(0.06, 0.08, 0.12)), a);
  }

  const basePlateMat = createClearPolyGlassMat({
    flatAlpha: 0.055,
    edgeAlpha: 0.48,
    tirStrength: 0.65,
    specBoost: 1.05,
    darkInkEdge: 0.6,
  });
  const baseWallMat = createClearPolyGlassMat({
    flatAlpha: 0.12,
    edgeAlpha: 0.56,
    tirStrength: 0.78,
    specBoost: 1.25,
    darkInkEdge: 0.62,
  });
  const trayDeckMat = createClearPolyGlassMat({
    flatAlpha: 0.11,
    edgeAlpha: 0.62,
    tirStrength: 0.95,
    specBoost: 1.2,
    darkInkEdge: 0.78,
  });
  const trayEdgeMat = createClearPolyGlassMat({
    flatAlpha: 0.16,
    edgeAlpha: 0.8,
    tirStrength: 1.35,
    specBoost: 1.4,
    darkInkEdge: 0.95,
  });
  const trayHubMat = createClearPolyGlassMat({
    flatAlpha: 0.22,
    edgeAlpha: 0.82,
    tirStrength: 1.3,
    specBoost: 1.55,
    darkInkEdge: 0.92,
  });
  const smokedTrayMat = createClearPolyGlassMat({
    flatAlpha: 0.28,
    edgeAlpha: 0.84,
    tirStrength: 1.15,
    specBoost: 1.2,
    tint: 0x1e_24_30,
    tintStrength: 0.72,
  });

  const cdPolyFlatMat = createCDPolyRefractMat(false);
  const cdPolyEdgeMat = createCDPolyRefractMat(true);
  const lidPaneMat = createFrontLidRefractMat(true, 0.75);
  const lidRimMat = createFrontLidRefractMat(false, 1.2);

  const allMaterials = [
    lidThicknessMat,
    basePlateMat,
    baseWallMat,
    trayDeckMat,
    trayEdgeMat,
    trayHubMat,
    smokedTrayMat,
    trayCdShadowMat,
    cdMetalMat,
    cdPolyFlatMat,
    cdPolyEdgeMat,
    bookletFrontMat,
    lidPaneMat,
    lidRimMat,
    obiShadowMat,
  ];

  return {
    lidThicknessMat,
    basePlateMat,
    baseWallMat,
    trayDeckMat,
    trayEdgeMat,
    trayHubMat,
    smokedTrayMat,
    trayCdShadowMat,
    cdMetalMat,
    cdPolyFlatMat,
    cdPolyEdgeMat,
    bookletFrontMat,
    lidPaneMat,
    lidRimMat,
    obiShadowMat,
    setIsLightStudio(isLight: boolean) {
      uIsLight.value = isLight ? 1.0 : 0.0;
    },
    setUseCdRefract(use: boolean) {
      uUseCdRefract.value = use ? 1.0 : 0.0;
    },
    setUseLidRefract(use: boolean) {
      uUseLidRefract.value = use ? 1.0 : 0.0;
    },
    setResolution() {
      // TSL の screenUV はビューポート解像度に自動追従するため更新不要
    },
    setJacketMap(nextTexture) {
      jacketTexNode.value = nextTexture;
    },
    dispose() {
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
