import {
  clamp,
  cos,
  diffuseColor,
  dot,
  float,
  max,
  mix,
  normalView,
  normalize,
  positionGeometry,
  positionViewDirection,
  pow,
  sin,
  vec3,
} from "three/tsl";
import { PhysicalLightingModel } from "three/webgpu";
import type {
  LightingModelDirectInput,
  LightingModelReflectedLight,
  NodeBuilder,
} from "three/webgpu";
import { inv, noise, saturate, vec3Of } from "./display-tsl.ts";
import type { Vec3Node } from "./display-tsl.ts";

/** ヘッドホンのスエードの光の計算（recoda_3d_headhone.html の applyFabricSheen）。 */

/** noise の勾配（差分で求める）。 */
const gradient = (q: Vec3Node) =>
  vec3(
    noise(q.add(vec3(0.5, 0.0, 0.0))).sub(noise(q.sub(vec3(0.5, 0.0, 0.0)))),
    noise(q.add(vec3(0.0, 0.5, 0.0))).sub(noise(q.sub(vec3(0.0, 0.5, 0.0)))),
    noise(q.add(vec3(0.0, 0.0, 0.5))).sub(noise(q.sub(vec3(0.0, 0.0, 0.5)))),
  );

function suedeMicroNormalOffset(p: Vec3Node): Vec3Node {
  return gradient(p.mul(230.0))
    .mul(0.42)
    .add(gradient(p.mul(460.0)).mul(0.28));
}

function hasReflectedLight(
  context: unknown,
): context is { reflectedLight: LightingModelReflectedLight } {
  return typeof context === "object" && context !== null && "reflectedLight" in context;
}

/**
 * 見本の RE_Direct_Cloth（Filament の Charlie Sheen と回り込みの拡散）と、lights_fragment_end の後の書き換え。
 * r128 の directLight.color は光の強さそのもの（π を掛けない）なので、こちらの lightColor を π で割って同じ値にする。
 */
export class SuedeLightingModel extends PhysicalLightingModel {
  override direct({ lightDirection, lightColor, reflectedLight }: LightingModelDirectInput): void {
    const objPos = positionGeometry;
    const color = vec3Of(lightColor).div(Math.PI);
    const fiberTilt = suedeMicroNormalOffset(objPos);
    const n = normalize(normalView.add(fiberTilt.mul(0.48)));
    const nMacro = normalize(normalView);
    const v = normalize(positionViewDirection);
    const l = normalize(vec3Of(lightDirection));
    const h = normalize(l.add(v));
    const nDotLRaw = dot(n, l);
    const nDotL = saturate(nDotLRaw);
    const nDotV = clamp(dot(n, v), 0.001, 1.0);
    const nDotVMacro = clamp(dot(nMacro, v), 0.001, 1.0);
    const nDotH = saturate(dot(n, h));

    const napAngle = noise(objPos.mul(14.0)).mul(6.28318);
    const napDir = normalize(vec3(cos(napAngle), sin(napAngle), 0.35));
    const napResponse = float(1.0).add(dot(napDir, normalize(l.add(v.mul(0.5)))).mul(0.085));
    const fiberTip = noise(objPos.mul(320.0));
    const microGrain = mix(0.84, 1.14, fiberTip);

    const wrap = 0.5;
    const wrapDiff = saturate(nDotLRaw.add(wrap).div((1.0 + wrap) * (1.0 + wrap)));
    const subsurfaceTint = vec3(0.42, 0.13, 0.06);
    const coreDepth = mix(1.04, 0.86, pow(nDotVMacro, 1.35));
    const diffuseTerm = diffuseColor.rgb
      .mul(coreDepth)
      .mul(napResponse)
      .mul(microGrain)
      .mul(1.0 / Math.PI)
      .mul(
        vec3(nDotL).add(vec3(saturate(wrapDiff.sub(nDotL))).mul(vec3(0.56).add(subsurfaceTint))),
      );
    const directDiffuse = vec3Of(reflectedLight.directDiffuse);
    directDiffuse.addAssign(color.mul(diffuseTerm).mul(1.15));

    const sheenRoughness = 0.44;
    const sheenColor = vec3(1.0, 0.78, 0.66).mul(mix(0.75, 1.3, fiberTip));
    const invAlpha = 1.0 / Math.max(sheenRoughness * sheenRoughness, 0.004);
    const sin2h = max(inv(nDotH.mul(nDotH)), 0.0078125);
    const d = pow(sin2h, invAlpha * 0.5).mul((2.0 + invAlpha) / (2.0 * Math.PI));
    const vis = float(1.0).div(max(nDotL.add(nDotV).sub(nDotL.mul(nDotV)).mul(4.0), 0.0001));
    vec3Of(reflectedLight.directSpecular).addAssign(
      color.mul(sheenColor).mul(d.mul(vis).mul(nDotL)).mul(0.82).mul(napResponse),
    );
  }

  override indirect(builder: NodeBuilder): void {
    this.indirectDiffuse(builder);
    this.indirectSpecular(builder);
    // lights_fragment_end の後に差し込んでいた、縁の毛羽の光
    if (hasReflectedLight(builder.context)) {
      const { reflectedLight } = builder.context;
      const objPos = positionGeometry;
      const cNoV = saturate(dot(normalize(normalView), normalize(positionViewDirection)));
      const rimFiber = noise(objPos.mul(360.0));
      const ambCharlie = pow(inv(cNoV), 2.15)
        .mul(mix(0.32, 0.64, rimFiber))
        .add(0.02);
      vec3Of(reflectedLight.indirectSpecular).assign(
        vec3(1.0, 0.8, 0.68).mul(ambCharlie).mul(0.46),
      );
      vec3Of(reflectedLight.indirectDiffuse).mulAssign(mix(0.9, 1.08, rimFiber));
    }
    this.ambientOcclusion(builder);
  }
}
