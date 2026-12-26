import {
  abs,
  cameraPosition,
  clamp,
  dot,
  float,
  mix,
  modelWorldMatrix,
  normalView,
  normalize,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { Material, MeshPhysicalNodeMaterial } from "three/webgpu";
import {
  bayer4,
  displayNode,
  displayOutput,
  inv,
  ownFloat,
  readScreenBehind,
  saturate,
  viewNdv,
} from "./display-tsl.ts";
import type { Vec2Node, Vec3Node } from "./display-tsl.ts";
import { DESK_LIGHT } from "./studio.ts";

/** カセットの材質（recoda_3d_master_dual_zone_frosted_clear_cassette_tape.html）。 */

/** 見本の uFrost（曇りの強さ）の初期値。 */
const FROST = 0.62;
const GAUSS_OFFSETS = [0, 1.384615, -1.384615, 3.230769, -3.230769];
const GAUSS_WEIGHTS = [0.227027, 0.316216, 0.316216, 0.07027, 0.07027];

/**
 * 見本の曇り（半分の解像度で、縦横 2 回の 9 タップのガウスぼかし）。縦横を掛け合わせた 25 点で同じ重みにする。
 * 半分の解像度の 1 画素は、元の画面の 2 画素にあたる。
 */
function frostedAt(viewportAt: (uv: Vec2Node) => Vec3Node, uv: Vec2Node): Vec3Node {
  const texel = vec2(2.0).div(screenSize);
  let acc: Vec3Node = vec3(0.0);
  GAUSS_OFFSETS.forEach((ox, i) => {
    GAUSS_OFFSETS.forEach((oy, j) => {
      const weight = (GAUSS_WEIGHTS[i] ?? 0) * (GAUSS_WEIGHTS[j] ?? 0);
      acc = acc.add(viewportAt(uv.add(texel.mul(vec2(ox, oy)))).mul(weight));
    });
  });
  return acc;
}

/** 見本の applyPolycarbonateShader。背景を屈折させて透かし、曇りの部分はぼかした背景を使う。 */
export function tuneCassettePolycarbonate(
  material: MeshPhysicalNodeMaterial,
  isFrosted: boolean,
): Material {
  material.transparent = true;
  material.depthWrite = false;
  material.roughness = isFrosted ? 0.3 : 0.05;
  material.metalness = 0;
  material.clearcoat = isFrosted ? 0.45 : 1;
  material.clearcoatRoughness = isFrosted ? 0.24 : 0.035;
  material.envMapIntensity = isFrosted ? 1.4 : 1.95;
  displayOutput(material, (display) => {
    const nv = normalView;
    const ndv = saturate(abs(dot(nv, positionViewDirection)));
    const refrAmt = isFrosted ? 0.014 : 0.007;
    // WebGPU の画面の座標は上が 0 なので、GLSL（下が 0）と縦の向きを揃える
    const offset = vec2(nv.x, nv.y.negate())
      .mul(refrAmt)
      .mul(inv(ndv.mul(0.35)));
    const refrUV = clamp(screenUV.sub(offset), vec2(0.002), vec2(0.998));
    const screenAt = readScreenBehind();
    const viewportAt = (uv: Vec2Node) => screenAt(clamp(uv, vec2(0.002), vec2(0.998))).rgb;
    const bgSharp = viewportAt(refrUV);
    const bgBlur = frostedAt(viewportAt, refrUV);
    const frostMix = isFrosted
      ? Math.min(Math.max(0.42 + 0.58 * FROST, 0), 1)
      : Math.min(Math.max(0.04 + 0.14 * FROST, 0), 0.38);
    let transmitted: Vec3Node = mix(bgSharp, bgBlur, frostMix);
    const tirBand = smoothstep(0.05, 0.24, ndv).mul(inv(smoothstep(0.32, 0.7, ndv)));
    const edgeDepth = mix(float(1.0), float(isFrosted ? 0.62 : 0.74), pow(inv(ndv), 1.8));
    const milkyVeil = isFrosted ? 0.22 * FROST : 0.04 * FROST;
    transmitted = mix(transmitted.mul(edgeDepth), vec3(0.93, 0.94, 0.955), milkyVeil);
    transmitted = mix(transmitted, vec3(0.46, 0.49, 0.54), tirBand.mul(isFrosted ? 0.34 : 0.18));
    const fresnel = float(0.0504).add(pow(inv(ndv), isFrosted ? 2.8 : 3.8).mul(0.9496));
    let finalCol: Vec3Node = mix(
      transmitted,
      display,
      clamp(fresnel.mul(isFrosted ? 0.8 : 0.88).add(isFrosted ? 0.1 : 0.04), 0.0, 0.92),
    );
    finalCol = finalCol.add(
      vec3(0.98, 0.99, 1.0)
        .mul(pow(inv(ndv), 4.4))
        .mul(isFrosted ? 0.34 : 0.46),
    );
    const outAlpha = isFrosted
      ? clamp(mix(float(0.58 + 0.24 * FROST), float(0.96), pow(inv(ndv), 1.5)), 0.45, 0.97)
      : float(1.0);
    return vec4(finalCol, outAlpha);
  });
  // 見本の createTranslucentDepthMaterial。Bayer の網点で影を間引き、半透明の樹脂の薄い影にする
  const shadowOpacity = isFrosted ? 0.34 + (0.62 - 0.34) * FROST : 0.18 + (0.34 - 0.18) * FROST;
  material.maskShadowNode = bayer4(screenCoordinate).lessThan(shadowOpacity);
  return material;
}

/** 見本の白い POM（ジュラコン）のリールと歯。斜めの面の暗さと、縁の反射。 */
const DELRIN_OUTPUT = displayNode((display, alpha) => {
  const ndv = viewNdv();
  const edgeDark = mix(ownFloat("edgeDark"), float(1.0), pow(ndv, 0.72));
  const pomFresnel = float(0.037).add(pow(inv(ndv), 3.8).mul(0.963));
  return vec4(display.mul(edgeDark).add(vec3(0.96, 0.98, 1.0).mul(pomFresnel).mul(0.34)), alpha);
});

/** リールと歯は同じ式で描き、違う値だけを材質に持たせる（display-tsl.ts の ownFloat）。 */
export function tuneDelrin(material: MeshPhysicalNodeMaterial, isTooth: boolean): Material {
  material.outputNode = DELRIN_OUTPUT;
  material.userData = { edgeDark: isTooth ? 0.52 : 0.74 };
  return material;
}

/**
 * 見本の applyTapeAnisoShader（後から定義された方）。巻いたテープの溝に沿った放射状の反射。
 * 真上のカメラでも扇形の照り返しが出るよう、半ベクトルを巻きの面に落として比べる（見本との違い）。
 */
export function tuneTapePack(material: MeshPhysicalNodeMaterial): Material {
  const tapeLight = vec3(...DESK_LIGHT.keyDirection);
  return displayOutput(material, (display, alpha) => {
    const localRad = normalize(vec3(positionLocal.x, positionLocal.y, 0.0001));
    const worldRad = normalize(modelWorldMatrix.mul(vec4(localRad, 0.0)).xyz);
    const vW = normalize(cameraPosition.sub(positionWorld));
    const hW = normalize(normalize(tapeLight).add(vW));
    // 見本は斜めから見るので H が溝の面に寝ていて、扇形の照り返しが出る。ここは真上から見るので H がほぼ巻きの軸を向き、
    // そのままでは照り返しが消える。溝は巻きの面の中で光を返すので、H を巻きの面に落とした向きで比べる
    // （同心の筋に横から光を当てると、真上から見ても扇形に光るのと同じ）
    const reelAxis = normalize(modelWorldMatrix.mul(vec4(0.0, 0.0, 1.0, 0.0)).xyz);
    const hPlane = hW.sub(reelAxis.mul(dot(hW, reelAxis)));
    const radAlign = abs(dot(normalize(worldRad), normalize(hPlane.add(vec3(1e-5, 0.0, 0.0)))));
    const anisoLobe = pow(radAlign, 4.5).mul(0.24);
    return vec4(display.add(vec3(0.42, 0.26, 0.18).mul(anisoLobe)), alpha);
  });
}

export function tuneFelt(material: MeshPhysicalNodeMaterial): Material {
  material.envMapIntensity = 0.22;
  return displayOutput(material, (display, alpha) => {
    const ndv = viewNdv();
    return vec4(
      display.add(
        vec3(0.45, 0.44, 0.43)
          .mul(pow(inv(ndv), 2.1))
          .mul(0.36),
      ),
      alpha,
    );
  });
}
