import {
  Discard,
  Fn,
  If,
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  float,
  frontFacing,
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
  texture,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { DoubleSide, FrontSide, MeshBasicNodeMaterial, NoColorSpace } from "three/webgpu";
import type { DataTexture } from "three/webgpu";
import { gauss, inv, readScreenBehind, saturate } from "./display-tsl.ts";
import type { FloatNode, Vec3Node } from "./display-tsl.ts";
import { clamp01 } from "./easing.ts";
import { pixelTexture } from "./pixel-texture.ts";
import { DESK_LIGHT } from "./studio.ts";

/** CD の材質（unprinted-silver-cd.glb の材質を差し替える。式は見本の applyCDShaders.ts）。 */

// IEC 60908 正規化半径（R_OUTER = 0.0600 m 基準）
const CD_R_OUTER = 0.06;
const CD_RN_HOLE = 0.0075 / CD_R_OUTER;
const CD_RN_CLAMP = 0.017 / CD_R_OUTER;
const CD_RN_STACK = 0.0176 / CD_R_OUTER;
const CD_RN_MIRROR = 0.023 / CD_R_OUTER;
const CD_RN_PROG = 0.0526 / CD_R_OUTER;
const CD_RN_DATA = 0.0583 / CD_R_OUTER;

const CD_L1 = vec3(...DESK_LIGHT.cdPrimary);
const CD_L2 = vec3(...DESK_LIGHT.cdSecondary);
const CD_SOFTBOX = vec3(...DESK_LIGHT.cdSoftbox);
const CD_LIGHT_POS_1 = vec3(...DESK_LIGHT.cdLightPos1);
const CD_LIGHT_POS_2 = vec3(...DESK_LIGHT.cdLightPos2);
const CD_LIGHT_POS_3 = vec3(...DESK_LIGHT.cdLightPos3);

/** マトリクスバーコードのバーの数と、1 本目の向き、隣のバーとの角度（ラジアン）。 */
const BAR_COUNT = 180;
const BAR_START = -0.35;
const BAR_STEP = (Math.PI * 1.18) / BAR_COUNT;

/**
 * applyCDShaders.ts の makeMatrixBarcodeTex と同じ乱数・配置で 512×512 のマトリクスバーコードを描く。
 * worklet スレッドでも動くよう、Canvas や Skia に頼らず DataTexture を直接生成する。
 */
function createCdMatrixBarcodeTexture(): DataTexture {
  const size = 512;
  const half = size / 2;
  const rBarIn = (CD_RN_CLAMP + 0.024) * half;
  const rBarOut = (CD_RN_MIRROR - 0.018) * half;

  let seed = 4_182_026;
  const rand = () => {
    seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };

  type Bar = { cosA: number; sinA: number; halfWidth: number };
  /** i 番目の向きのバー。間引いた向きは null。 */
  const bars: Array<Bar | null> = [];
  for (let i = 0; i < BAR_COUNT; i += 1) {
    const ang = BAR_START + (i / BAR_COUNT) * Math.PI * 1.18;
    if (rand() < 0.32) {
      bars.push(null);
      continue;
    }
    const lineWidth = rand() > 0.45 ? 0.8 : 1.6;
    bars.push({ cosA: Math.cos(ang), sinA: Math.sin(ang), halfWidth: lineWidth * 0.5 });
  }

  const pixels = new Uint8Array(size * size * 4);
  const rRingIn = rBarIn - 2;
  const rRingOut = rBarOut + 2;
  const minR = rRingIn - 2;
  const maxR = rRingOut + 2;
  const minBound = Math.max(0, Math.floor(half - maxR - 1));
  const maxBound = Math.min(size - 1, Math.ceil(half + maxR + 1));

  for (let py = minBound; py <= maxBound; py += 1) {
    const dy = py + 0.5 - half;
    for (let px = minBound; px <= maxBound; px += 1) {
      const dx = px + 0.5 - half;
      const r = Math.hypot(dx, dy);
      if (r < minR || r > maxR) {
        continue;
      }

      // 180 本の放射状バー（rgba(16, 18, 24, 0.90)）
      let barCoverage = 0;
      if (r >= rBarIn - 1 && r <= rBarOut + 1) {
        const radialMask = clamp01(r - (rBarIn - 0.5)) * clamp01(rBarOut + 0.5 - r);
        // 太いバーでも、中心の線から 1.3 画素より離れた点には色が付かない。その範囲の向きのバーだけを調べる
        const angle = Math.atan2(dy, dx);
        const turn = angle < BAR_START - Math.PI / 4 ? angle + Math.PI * 2 : angle;
        const at = (turn - BAR_START) / BAR_STEP;
        const reach = Math.asin(Math.min(1, 1.5 / r)) / BAR_STEP + 1;
        for (let i = Math.max(0, Math.ceil(at - reach)); i <= at + reach; i += 1) {
          const bar = bars[i];
          if (!bar) {
            continue;
          }
          const along = dx * bar.cosA + dy * bar.sinA;
          if (along <= 0) {
            continue;
          }
          const perp = Math.abs(-dx * bar.sinA + dy * bar.cosA);
          barCoverage = Math.max(barCoverage, clamp01(bar.halfWidth + 0.5 - perp) * radialMask);
        }
      }
      const barAlpha = barCoverage * 0.9;

      // 2 本のガイド円（lineWidth = 1.0, rgba(20, 24, 32, 0.50)）
      const ringDist = Math.min(Math.abs(r - rRingIn), Math.abs(r - rRingOut));
      const ringAlpha = clamp01(1.0 - ringDist) * 0.5;

      // バーの上にガイド円をストレートアルファで合成
      const outA = ringAlpha + barAlpha * (1 - ringAlpha);
      if (outA <= 0.001) {
        continue;
      }
      const invA = 1 / outA;
      const offset = (py * size + px) * 4;
      const over = (ring: number, bar: number) =>
        Math.round((ring * ringAlpha + bar * barAlpha * (1 - ringAlpha)) * invA);
      pixels[offset] = over(20, 16);
      pixels[offset + 1] = over(24, 18);
      pixels[offset + 2] = over(32, 24);
      pixels[offset + 3] = Math.round(outA * 255);
    }
  }

  return pixelTexture({ pixels, width: size, height: size }, NoColorSpace, 4);
}

let matrixBarcode: DataTexture | null = null;

function spectralRGB(wl: FloatNode): Vec3Node {
  const r = gauss(wl.sub(615.0).div(62.0))
    .mul(1.05)
    .add(gauss(wl.sub(418.0).div(28.0)).mul(0.42));
  const g = gauss(wl.sub(540.0).div(56.0)).mul(1.02);
  const b = gauss(wl.sub(462.0).div(48.0)).mul(1.05);
  const vis = smoothstep(375.0, 415.0, wl).mul(inv(smoothstep(665.0, 715.0, wl)));
  return clamp(vec3(r, g, b).mul(vis), 0.0, 1.0);
}

function evalGrating(
  light: Vec3Node,
  view: Vec3Node,
  normal: Vec3Node,
  tangent: Vec3Node,
  radial: Vec3Node,
  pitMask: FloatNode,
  rainbowAmp: number,
  intensity: number,
): Vec3Node {
  const h = normalize(light.add(view));
  const ndl = max(dot(normal, light), 0.0);
  const ndh = max(dot(normal, h), 0.0);
  const tdh = dot(tangent, h);
  const tdh2 = tdh.mul(tdh);
  const grooveAlign = exp(tdh2.negate().div(0.018));
  const wideFan = exp(tdh2.negate().div(0.075));
  const sinSum = abs(dot(radial, light).add(dot(radial, view)));
  const diffCol = spectralRGB(sinSum.mul(800.0))
    .mul(1.12)
    .add(spectralRGB(sinSum.mul(533.0)).mul(0.52))
    .add(spectralRGB(sinSum.mul(1600.0)).mul(0.88));
  const anisoSpec = pow(max(inv(abs(tdh)), 0.0), 22.0)
    .mul(pow(ndh, 3.8))
    .mul(0.9);
  const mirrorSpec = pow(ndh, 130.0).mul(1.1);
  return vec3(0.96, 0.97, 1.0)
    .mul(mirrorSpec.add(anisoSpec.mul(pitMask)))
    .add(
      diffCol
        .mul(grooveAlign.mul(0.6).add(wideFan.mul(0.22)))
        .mul(pitMask)
        .mul(rainbowAmp),
    )
    .mul(float(0.3).add(ndl.mul(0.7)))
    .mul(intensity);
}

/**
 * 1. Metallic Layer Shader（applyCDShaders.ts の makeMetalMat）。
 * 表面は未印刷シルバー、裏面は 1.6 µm ピッチの放射状虹色回折とマトリクスバーコードを描く。
 * オンボーディングの机は明るいライトスタジオ（isLight = 1.0）として計算する。
 */
export function createCdMetalMaterial(isTopSide: boolean): MeshBasicNodeMaterial {
  const matrixMap = isTopSide ? null : (matrixBarcode ??= createCdMatrixBarcodeTexture());
  const color = Fn(() => {
    const lpNorm = positionLocal.xy.div(CD_R_OUTER);
    const r = length(lpNorm);
    If(r.lessThan(CD_RN_CLAMP).or(r.greaterThan(CD_RN_DATA)), () => {
      Discard();
    });

    const wn = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz);
    const wr = normalize(modelWorldMatrix.mul(vec4(1.0, 0.0, 0.0, 0.0)).xyz);
    const wu = normalize(modelWorldMatrix.mul(vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    const view = normalize(cameraPosition.sub(positionWorld));
    const ndv = saturate(dot(wn, view));

    const lRad = normalize(lpNorm.add(vec2(1e-5)));
    const lTan = vec2(lRad.y.negate(), lRad.x);
    const radial = normalize(wr.mul(lRad.x).add(wu.mul(lRad.y)));
    const tangent = normalize(wr.mul(lTan.x).add(wu.mul(lTan.y)));

    const inData = smoothstep(CD_RN_MIRROR - 0.004, CD_RN_MIRROR + 0.006, r);
    const inLead = smoothstep(CD_RN_PROG - 0.006, CD_RN_PROG + 0.006, r);
    const pitMask = inData.mul(inv(inLead.mul(0.24)));

    const refl = reflect(view.negate(), wn);
    const sg = float(0.5).add(refl.y.mul(0.5));
    let envLight: Vec3Node = mix(
      vec3(0.68, 0.71, 0.75),
      vec3(0.95, 0.96, 0.98),
      smoothstep(0.15, 0.85, sg),
    );
    envLight = mix(envLight, vec3(0.38, 0.41, 0.46), gauss(refl.y.add(0.14).mul(3.8)).mul(0.36));

    let baseMetal: Vec3Node = envLight;
    if (isTopSide) {
      const clampSatin = mix(
        vec3(0.56, 0.58, 0.62),
        vec3(0.74, 0.76, 0.8),
        smoothstep(0.1, 0.9, sg),
      );
      baseMetal = mix(clampSatin, baseMetal.mul(vec3(0.99, 0.985, 0.975)), inData);
    } else {
      baseMetal = baseMetal.mul(mix(float(1.06), mix(float(0.92), float(0.98), inLead), inData));
    }
    baseMetal = baseMetal.add(
      vec3(
        sin(r.mul(680.0))
          .mul(isTopSide ? 0.007 : 0.012)
          .mul(inData),
      ),
    );

    // ディスク中心からの有限距離スタジオライト（曲線状の虹色回折アークを再現する）
    const wCenter = modelWorldMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    const discScale = length(modelWorldMatrix.mul(vec4(CD_R_OUTER, 0.0, 0.0, 0.0)).xyz);
    const pRel = positionWorld.sub(wCenter).div(max(discScale, 1e-4));
    const lp1 = normalize(CD_LIGHT_POS_1.sub(pRel));
    const lp2 = normalize(CD_LIGHT_POS_2.sub(pRel));
    const lp3 = normalize(CD_LIGHT_POS_3.sub(pRel));

    const rAmp = isTopSide ? 0.1 : 0.42;
    const diff = evalGrating(lp1, view, wn, tangent, radial, pitMask, rAmp, 0.85)
      .add(evalGrating(lp2, view, wn, tangent, radial, pitMask, rAmp, 0.55))
      .add(evalGrating(lp3, view, wn, tangent, radial, pitMask, rAmp, 0.3));
    let col: Vec3Node = mix(baseMetal, vec3(0.96, 0.98, 1.0), pow(inv(ndv), 3.2).mul(0.42)).add(
      diff,
    );

    const ringFade = inv(gauss(r.sub(CD_RN_MIRROR).div(0.003)).mul(0.42)).sub(
      gauss(r.sub(CD_RN_PROG).div(0.003)).mul(isTopSide ? 0.1 : 0.22),
    );
    col = col.mul(ringFade);

    if (matrixMap) {
      const uv = lpNorm.mul(0.5).add(0.5);
      // DataTexture（flipY = false）では uv.y が CanvasTexture（flipY = true）の 1.0 - uv.y と同じ向きになる
      const bc = texture(matrixMap, vec2(uv.x, uv.y));
      col = mix(col, bc.rgb, bc.a.mul(inv(inData)).mul(0.92));
    }
    return vec4(col, 1.0);
  })();

  const material = new MeshBasicNodeMaterial();
  material.name = isTopSide ? "UnprintedSilverTop_Lacquer" : "CDDataSide_AluminumDiffraction";
  material.side = FrontSide;
  material.transparent = false;
  material.depthWrite = true;
  material.colorNode = color;
  return material;
}

/**
 * 2. Clear Polycarbonate Snell Refraction Shader（applyCDShaders.ts の polyMat）。
 * readScreenBehind で不透明パス（机＋CD の金属層＋周囲の物）を色収差付きで屈折させ、
 * スタッキングリングのレンズ効果・透明樹脂の陰影・全反射帯・ハイライトを重ねる。
 */
export function createCdPolycarbonateMaterial(): MeshBasicNodeMaterial {
  const color = Fn(() => {
    const lpNorm = positionLocal.xy.div(CD_R_OUTER);
    const ln = normalize(normalLocal);
    const wnRaw = normalize(modelWorldMatrix.mul(vec4(normalLocal, 0.0)).xyz);
    const wn = select(frontFacing, wnRaw, wnRaw.negate());
    const view = normalize(cameraPosition.sub(positionWorld));
    // normalView はすでに frontFacing を反映したビュー空間法線
    const vn = normalize(normalView);
    const ndv = saturate(dot(wn, view));
    const isWall = inv(smoothstep(0.65, 0.9, abs(ln.z)));

    const r = length(lpNorm);
    const radDir = normalize(lpNorm.add(vec2(1e-5)));
    const keyXY = normalize(
      vec2(DESK_LIGHT.cdPrimary[0], DESK_LIGHT.cdPrimary[1]).add(vec2(0.001)),
    );
    const lightGrad = saturate(float(0.5).sub(dot(radDir, keyXY).mul(0.5)));

    const inClearHub = inv(smoothstep(CD_RN_CLAMP - 0.015, CD_RN_CLAMP + 0.015, r));
    const stackBand = gauss(r.sub(CD_RN_STACK).div(0.014));
    const holeRim = gauss(r.sub(CD_RN_HOLE).div(0.014));
    const outerRim = smoothstep(0.955, 0.995, r);

    const plasticShadow = inClearHub
      .mul(float(0.08).add(lightGrad.mul(0.16)))
      .add(stackBand.mul(float(0.14).add(lightGrad.mul(0.18))))
      .add(holeRim.mul(float(0.18).add(lightGrad.mul(0.22))))
      .add(outerRim.mul(float(0.12).add(lightGrad.mul(0.2))));
    const causticStack = stackBand.mul(pow(inv(lightGrad), 2.6)).mul(0.26);
    const causticOuter = outerRim.mul(pow(inv(lightGrad), 3.0)).mul(0.3);

    const tirBand = isWall
      .mul(smoothstep(0.56, 0.3, ndv))
      .mul(smoothstep(0.05, 0.22, ndv))
      .mul(0.62);
    const rimSilver = isWall.mul(smoothstep(0.26, 0.03, ndv)).mul(0.44);
    const fresnel = pow(inv(ndv), 3.8);

    const h1 = normalize(CD_L1.add(view));
    const h2 = normalize(CD_L2.add(view));
    const refl = reflect(view.negate(), wn);
    const wallMask = isWall.greaterThan(0.5);
    const spec1 = pow(max(dot(wn, h1), 0.0), 180.0).mul(select(wallMask, 1.45, 0.72));
    const spec2 = pow(max(dot(wn, h2), 0.0), 85.0).mul(select(wallMask, 0.75, 0.3));
    const softbox = smoothstep(0.76, 0.95, dot(refl, CD_SOFTBOX)).mul(select(wallMask, 0.42, 0.18));
    const specAll = clamp(
      spec1.add(spec2).add(softbox).add(causticStack).add(causticOuter),
      0.0,
      1.5,
    );

    const refrDir = refract(vec3(0.0, 0.0, -1.0), vn, 1.0 / 1.585);
    const ringLens = gauss(r.sub(CD_RN_STACK).div(0.012))
      .mul(0.85)
      .add(gauss(r.sub(CD_RN_HOLE).div(0.014)).mul(1.1))
      .add(gauss(r.sub(1.0).div(0.018)).mul(1.05));
    const bendAmp = select(wallMask, float(0.0135), float(0.0028).add(ringLens.mul(0.0065)));
    const disp = select(wallMask.or(ringLens.greaterThan(0.25)), float(0.08), float(0.015));

    const offRaw = vn.xy
      .mul(0.58)
      .add(refrDir.xy.mul(0.42))
      .add(radDir.mul(ringLens).mul(0.35))
      .mul(bendAmp);
    // WebGPU の screenUV は上が 0 なので、GLSL（下が 0）と縦の向きを揃える
    const off = vec2(offRaw.x, offRaw.y.negate());
    const uvR = clamp(screenUV.add(off.mul(inv(disp))), vec2(0.001), vec2(0.999));
    const uvG = clamp(screenUV.add(off), vec2(0.001), vec2(0.999));
    const uvB = clamp(screenUV.add(off.mul(float(1.0).add(disp))), vec2(0.001), vec2(0.999));

    const screenAt = readScreenBehind();
    let refrCol: Vec3Node = vec3(screenAt(uvR).r, screenAt(uvG).g, screenAt(uvB).b);

    const polyTint = mix(
      vec3(0.94, 0.96, 0.99),
      vec3(0.89, 0.93, 0.98),
      saturate(isWall.mul(0.7).add(ringLens.mul(0.5))),
    );
    refrCol = refrCol.mul(polyTint);
    refrCol = refrCol.mul(mix(vec3(1.0), vec3(0.74, 0.78, 0.85), plasticShadow));
    refrCol = mix(refrCol, vec3(0.22, 0.25, 0.31), tirBand.mul(0.62));
    refrCol = mix(
      refrCol,
      vec3(0.92, 0.95, 0.99),
      rimSilver.mul(0.48).add(inv(isWall).mul(fresnel).mul(0.32)),
    );

    return vec4(refrCol.add(vec3(1.0).mul(specAll).mul(0.85)), 1.0);
  })();

  const material = new MeshBasicNodeMaterial();
  material.name = "ClearPolycarbonate_IOR1585";
  material.side = DoubleSide;
  material.transparent = true;
  material.depthWrite = false;
  material.colorNode = color;
  return material;
}
