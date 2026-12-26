import { AdditiveBlending, Color, DoubleSide, ShaderMaterial, Vector2, Vector3 } from "three";
import { PREMIUM_CD_CASE_DIMS } from "./blind-cd-asset/case-geometry.ts";
import type {
  BlindCdCaseMaterialSet,
  BlindCdCaseMaterialsInput,
} from "./blind-cd-asset/shaders.ts";

const {
  WELL_X,
  CD_R_HOLE,
  CD_R_STEP,
  CD_R_CLAMP,
  CD_R_STACK,
  CD_R_MIRROR,
  CD_R_PROG,
  CD_R_DATA,
  CD_R_OUTER,
} = PREMIUM_CD_CASE_DIMS;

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
 * PremiumCDCase の光学シェーダー群（8 種）の WebGLRenderer 用 GLSL 実装。
 * WebGPURenderer では同じ数式を TSL で書いた blind-cd-asset-tsl.ts を使う。
 */
export function createGlslCaseMaterials(input: BlindCdCaseMaterialsInput): BlindCdCaseMaterialSet {
  const uIsLightShared = { value: input.isLightStudio ? 1.0 : 0.0 };
  const uLight1Dir = { value: new Vector3(0.45, 0.64, 0.68).normalize() };
  const uLight2Dir = { value: new Vector3(-0.62, 0.36, 0.68).normalize() };
  const uLight3Dir = { value: new Vector3(0.18, -0.74, 0.64).normalize() };
  const opticalResolution = new Vector2(input.resolution.x, input.resolution.y);

  // 1. FrontLid 厚み FBO 用（AdditiveBlending）
  const lidThicknessMat = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec3 vWN, vWP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        vWN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWN, vWP;
      void main() {
        vec3 N = normalize(vWN);
        vec3 V = normalize(cameraPosition - vWP);
        float ndv = abs(dot(N, V));
        float pathLen = clamp(0.12 / max(ndv, 0.14), 0.08, 0.72);
        float grazing = pow(1.0 - ndv, 2.2) * 0.42;
        gl_FragColor = vec4(pathLen * 0.40, 0.16, grazing, 1.0);
      }
    `,
  });

  // 2. 3-Zone Crystal Polycarbonate Glass (Case BaseShell & DiscTray)
  function createClearPolyGlassMat(opts: ClearPolyGlassOpts = {}): ShaderMaterial {
    return new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uIsLight: uIsLightShared,
        uKeyDir: uLight1Dir,
        uFillDir: uLight2Dir,
        uRimDir: uLight3Dir,
        uTirStrength: { value: opts.tirStrength ?? 1.0 },
        uFlatAlpha: { value: opts.flatAlpha ?? 0.06 },
        uEdgeAlpha: { value: opts.edgeAlpha ?? 0.72 },
        uSpecBoost: { value: opts.specBoost ?? 1.2 },
        uTintColor: { value: new Color(opts.tint ?? 0xe8_ed_f5) },
        uTintStrength: { value: opts.tintStrength ?? 0.0 },
        uDarkInkEdge: { value: opts.darkInkEdge ?? 0.8 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWN, vWP, vLN;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWP = wp.xyz;
          vWN = normalize(mat3(modelMatrix) * normal);
          vLN = normalize(normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIsLight, uTirStrength, uFlatAlpha, uEdgeAlpha, uSpecBoost, uTintStrength, uDarkInkEdge;
        uniform vec3 uKeyDir, uFillDir, uRimDir, uTintColor;
        varying vec3 vWN, vWP, vLN;

        void main() {
          vec3 N = normalize(vWN);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWP);
          float ndv = clamp(dot(N, V), 0.0, 1.0);

          float isCurvedOrWall = 1.0 - smoothstep(0.86, 0.96, abs(normalize(vLN).z));
          float fresnel = 0.051 + 0.949 * pow(1.0 - ndv, 3.6);

          float tirBand = smoothstep(0.56, 0.34, ndv) * smoothstep(0.06, 0.26, ndv) * uTirStrength * isCurvedOrWall;
          float rimSilver = smoothstep(0.28, 0.03, ndv) * isCurvedOrWall;

          vec3 H1 = normalize(uKeyDir + V);
          vec3 H2 = normalize(uFillDir + V);
          vec3 H3 = normalize(uRimDir + V);
          vec3 R = reflect(-V, N);

          float spec1 = pow(max(dot(N, H1), 0.0), 140.0) * 1.25 * uSpecBoost;
          float spec2 = pow(max(dot(N, H2), 0.0), 65.0) * 0.75 * uSpecBoost;
          float spec3 = pow(max(dot(N, H3), 0.0), 55.0) * 0.50 * uSpecBoost;
          float boxTop  = smoothstep(0.55, 0.90, dot(R, normalize(vec3(0.18, 0.82, 0.54)))) * 0.52 * uSpecBoost;
          float boxSide = smoothstep(0.62, 0.92, dot(R, normalize(vec3(-0.76, 0.28, 0.58)))) * 0.42 * uSpecBoost;
          float specAll = clamp(spec1 + spec2 + spec3 + boxTop + boxSide, 0.0, 1.4);

          float coolGrad = 0.5 + 0.5 * dot(N, normalize(vec3(-0.35, 0.65, 0.65)));
          vec3 lightBase = mix(vec3(0.76, 0.79, 0.84), vec3(0.95, 0.97, 0.99), coolGrad);
          vec3 darkBase  = mix(vec3(0.28, 0.34, 0.42), vec3(0.74, 0.82, 0.92), fresnel);

          vec3 colLight = mix(lightBase, vec3(0.20, 0.23, 0.28), clamp(tirBand * 0.78 * uDarkInkEdge, 0.0, 0.82));
          colLight = mix(colLight, vec3(0.84, 0.87, 0.91), rimSilver * 0.62);
          colLight = mix(colLight, vec3(1.0), clamp(specAll * 0.85, 0.0, 1.0));

          vec3 colDark = mix(darkBase, vec3(0.86, 0.93, 1.0), clamp((tirBand + rimSilver) * 0.60, 0.0, 0.82));
          colDark += vec3(1.0) * specAll * 0.75;

          vec3 finalCol = mix(colDark, colLight, uIsLight);
          if (uTintStrength > 0.01) {
            finalCol = mix(finalCol, uTintColor * (0.45 + 0.55 * coolGrad) + vec3(specAll * 0.6), uTintStrength * 0.75);
          }

          vec3 flatFresnelCol = mix(vec3(0.75, 0.82, 0.90), vec3(0.96, 0.98, 1.0), uIsLight);
          finalCol = mix(finalCol, flatFresnelCol, (1.0 - isCurvedOrWall) * fresnel * 0.65);

          float flatGrazingAlpha = uFlatAlpha + fresnel * 0.20;
          float wallAlpha = mix(uFlatAlpha + 0.06, uEdgeAlpha, clamp(tirBand * 0.85 + rimSilver * 0.42, 0.0, 0.82));
          float alphaTir = mix(flatGrazingAlpha, wallAlpha, isCurvedOrWall);
          float finalAlpha = clamp(max(alphaTir, clamp(specAll * 0.78, 0.0, 0.90)) + uTintStrength * 0.38, uFlatAlpha, 0.84);

          gl_FragColor = vec4(finalCol, finalAlpha);
        }
      `,
    });
  }

  // 3. CD Clear Polycarbonate Refraction + Translucent Plastic Shadow
  function createCDPolyRefractMat(isEdge: boolean): ShaderMaterial {
    return new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uCdBgMap: { value: input.cdBgMap },
        uResolution: { value: opticalResolution },
        uUseRefract: { value: 1.0 },
        uIsLight: uIsLightShared,
        uKeyDir: uLight1Dir,
        uFillDir: uLight2Dir,
        uIsEdge: { value: isEdge ? 1.0 : 0.0 },
        uCenterX: { value: WELL_X },
        uRHole: { value: CD_R_HOLE },
        uRStep: { value: CD_R_STEP },
        uRClamp: { value: CD_R_CLAMP },
        uRStack: { value: CD_R_STACK },
        uRData: { value: CD_R_DATA },
        uROuter: { value: CD_R_OUTER },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWN, vWP, vVN, vLN, vLP;
        void main() {
          vLP = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWP = wp.xyz;
          vWN = normalize(mat3(modelMatrix) * normal);
          vVN = normalize(normalMatrix * normal);
          vLN = normalize(normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uCdBgMap;
        uniform vec2 uResolution;
        uniform float uUseRefract, uIsLight, uIsEdge;
        uniform vec3 uKeyDir, uFillDir;
        uniform float uCenterX, uRHole, uRStep, uRClamp, uRStack, uRData, uROuter;
        varying vec3 vWN, vWP, vVN, vLN, vLP;

        void main() {
          vec2 screenUV = gl_FragCoord.xy / uResolution;
          vec3 N = normalize(vWN);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWP);
          vec3 VN = normalize(vVN);
          if (!gl_FrontFacing) VN = -VN;
          float ndv = clamp(dot(N, V), 0.0, 1.0);

          vec2 rel = (uIsEdge > 0.5) ? vec2(vLP.x - uCenterX, vLP.y) : vLP.xy;
          float r = length(rel);
          vec2 radDir = rel / max(r, 1e-4);

          float isWall = max(uIsEdge, 1.0 - smoothstep(0.86, 0.96, abs(normalize(vLN).z)));
          float fresnel = 0.051 + 0.949 * pow(1.0 - ndv, 3.6);

          float tirBand = smoothstep(0.56, 0.32, ndv) * smoothstep(0.06, 0.24, ndv) * isWall;
          float rimSilver = smoothstep(0.28, 0.03, ndv) * isWall;

          vec2 lOff = -normalize(uKeyDir.xy + vec2(0.001)) * 0.014;
          float rSh = length(rel - lOff);
          float shHole  = exp(-pow((rSh - (uRHole + 0.012)) / 0.022, 2.0)) * 0.24;
          float shStep  = exp(-pow((rSh - uRStep) / 0.014, 2.0)) * 0.14;
          float shStack = exp(-pow((rSh - uRStack) / 0.018, 2.0)) * 0.22;
          float shOuter = exp(-pow((rSh - (uROuter - 0.012)) / 0.024, 2.0)) * 0.22;
          float rLit = length(rel + lOff * 0.85);
          float causticStack = exp(-pow((rLit - uRStack) / 0.011, 2.0)) * 0.20;
          float causticOuter = exp(-pow((rLit - (uROuter - 0.008)) / 0.014, 2.0)) * 0.18;
          float plasticShadow = clamp(shHole + shStep + shStack + shOuter, 0.0, 0.34);

          vec3 H1 = normalize(uKeyDir + V);
          vec3 H2 = normalize(uFillDir + V);
          vec3 R = reflect(-V, N);
          float spec1 = pow(max(dot(N, H1), 0.0), 180.0) * (isWall > 0.5 ? 1.45 : 0.72);
          float spec2 = pow(max(dot(N, H2), 0.0), 85.0) * (isWall > 0.5 ? 0.75 : 0.30);
          float softbox = smoothstep(0.76, 0.95, dot(R, normalize(vec3(0.24, 0.72, 0.65)))) * (isWall > 0.5 ? 0.42 : 0.18);
          float specAll = clamp(spec1 + spec2 + softbox + causticStack + causticOuter, 0.0, 1.5);

          vec3 fallbackCol = mix(vec3(0.32, 0.38, 0.46), vec3(0.86, 0.89, 0.93), uIsLight);
          fallbackCol *= (1.0 - plasticShadow * 0.55);
          fallbackCol = mix(fallbackCol, vec3(0.20, 0.23, 0.28), tirBand * 0.65 * uIsLight);
          fallbackCol = mix(fallbackCol, vec3(0.88, 0.92, 0.96), rimSilver * 0.55);
          fallbackCol += vec3(1.0) * specAll * 0.80;
          float fallbackAlpha = clamp(max(0.05 + plasticShadow * 0.65 + fresnel * 0.20, tirBand * 0.65 + rimSilver * 0.38), 0.04, 0.82);

          if (uUseRefract < 0.5) {
            gl_FragColor = vec4(fallbackCol, fallbackAlpha);
            return;
          }

          vec3 refrDir = refract(-vec3(0.0, 0.0, 1.0), VN, 1.0 / 1.585);
          float ringLens = exp(-pow((r - uRStack) / 0.016, 2.0)) * 0.85
                         + exp(-pow((r - uRHole) / 0.018, 2.0)) * 1.10
                         + exp(-pow((r - uROuter) / 0.022, 2.0)) * 1.05;
          float bendAmp = (isWall > 0.5) ? 0.0135 : (0.0028 + ringLens * 0.0065);
          float disp = (isWall > 0.5 || ringLens > 0.25) ? 0.08 : 0.015;

          vec2 off = (VN.xy * 0.58 + refrDir.xy * 0.42 + radDir * ringLens * 0.35) * bendAmp;
          vec2 uvR = clamp(screenUV + off * (1.0 - disp), vec2(0.001), vec2(0.999));
          vec2 uvG = clamp(screenUV + off, vec2(0.001), vec2(0.999));
          vec2 uvB = clamp(screenUV + off * (1.0 + disp), vec2(0.001), vec2(0.999));

          vec4 bgG = texture2D(uCdBgMap, uvG);
          float bgAlpha = bgG.a;
          vec3 refrCol = vec3(
            texture2D(uCdBgMap, uvR).r,
            bgG.g,
            texture2D(uCdBgMap, uvB).b
          );

          vec3 polyTint = mix(vec3(0.94, 0.96, 0.99), vec3(0.89, 0.93, 0.98), clamp(isWall * 0.7 + ringLens * 0.5, 0.0, 1.0));
          refrCol *= polyTint;
          refrCol *= mix(vec3(1.0), vec3(0.74, 0.78, 0.85), plasticShadow * (0.55 + 0.45 * uIsLight));

          if (uIsLight > 0.5) {
            refrCol = mix(refrCol, vec3(0.22, 0.25, 0.31), tirBand * 0.62);
            refrCol = mix(refrCol, vec3(0.92, 0.95, 0.99), rimSilver * 0.48 + (1.0 - isWall) * fresnel * 0.32);
          } else {
            refrCol = mix(refrCol, vec3(0.84, 0.92, 1.0), (tirBand * 0.35 + rimSilver * 0.48));
          }

          vec3 refrFinal = refrCol + vec3(1.0) * specAll * 0.85;
          float bgMix = smoothstep(0.05, 0.35, bgAlpha);
          vec3 outCol = mix(fallbackCol, refrFinal, bgMix);
          float outAlpha = clamp(max(bgAlpha, fallbackAlpha), 0.0, 1.0);
          gl_FragColor = vec4(outCol, outAlpha);
        }
      `,
    });
  }

  // 4. Tray Floor Translucent Plastic Cast Shadow + Caustic Ring
  const trayCdShadowMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: {
      uIsLight: uIsLightShared,
      uKeyDir: uLight1Dir,
      uRHole: { value: CD_R_HOLE },
      uRClamp: { value: CD_R_CLAMP },
      uRStack: { value: CD_R_STACK },
      uROuter: { value: CD_R_OUTER },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLP;
      void main() {
        vLP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIsLight, uRHole, uRClamp, uRStack, uROuter;
      uniform vec3 uKeyDir;
      varying vec2 vLP;
      void main() {
        vec2 shPos = vLP + normalize(uKeyDir.xy + vec2(0.001)) * 0.024;
        float r = length(shPos);

        float hubBand = smoothstep(uRHole - 0.01, uRHole + 0.03, r) * (1.0 - smoothstep(uRClamp - 0.02, uRClamp + 0.04, r));
        float stackRingSh = exp(-pow((r - uRStack) / 0.022, 2.0)) * 0.65;
        float outerRimSh = exp(-pow((r - (uROuter - 0.015)) / 0.048, 2.0)) * 0.85;
        float discUnderAO = smoothstep(uRClamp, uRClamp + 0.08, r) * (1.0 - smoothstep(uROuter - 0.02, uROuter + 0.05, r)) * 0.28;

        float shadowAlpha = clamp((hubBand * 0.24 + stackRingSh * 0.34 + outerRimSh * 0.32 + discUnderAO) * (0.45 + 0.55 * uIsLight), 0.0, 0.36);
        float caustic = exp(-pow((r - (uROuter - 0.055)) / 0.018, 2.0)) * 0.14 * uIsLight;
        vec3 col = mix(vec3(0.08, 0.11, 0.16), vec3(0.95, 0.98, 1.0), clamp(caustic * 4.5, 0.0, 1.0));
        float finalA = max(shadowAlpha, caustic);
        if (finalA < 0.005) discard;
        gl_FragColor = vec4(col, finalA);
      }
    `,
  });

  // 5. FrontLid Optical Refraction Shader
  function createFrontLidRefractMat(isFlatWindow: boolean, refractScale: number): ShaderMaterial {
    return new ShaderMaterial({
      transparent: true,
      depthWrite: !isFlatWindow,
      side: DoubleSide,
      uniforms: {
        uMidMap: { value: input.midMap },
        uThicknessMap: { value: input.lidThicknessMap },
        uResolution: { value: opticalResolution },
        uIsLight: uIsLightShared,
        uUseRefract: { value: 1.0 },
        uKeyDir: uLight1Dir,
        uFillDir: uLight2Dir,
        uIsFlatWindow: { value: isFlatWindow ? 1.0 : 0.0 },
        uRefractScale: { value: refractScale },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWN, vWP, vVN;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWP = wp.xyz;
          vWN = normalize(mat3(modelMatrix) * normal);
          vVN = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMidMap, uThicknessMap;
        uniform vec2 uResolution;
        uniform float uIsLight, uUseRefract, uIsFlatWindow, uRefractScale;
        uniform vec3 uKeyDir, uFillDir;
        varying vec3 vWN, vWP, vVN;

        void main() {
          vec2 screenUV = gl_FragCoord.xy / uResolution;
          vec3 N = normalize(vWN);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWP);
          vec3 VN = normalize(vVN);
          if (!gl_FrontFacing) VN = -VN;
          float ndv = clamp(dot(N, V), 0.0, 1.0);

          vec3 H1 = normalize(uKeyDir + V);
          vec3 H2 = normalize(uFillDir + V);
          vec3 R = reflect(-V, N);
          float specKey = pow(max(dot(N, H1), 0.0), 220.0) * (uIsFlatWindow > 0.5 ? 0.62 : 1.35);
          float specFill = pow(max(dot(N, H2), 0.0), 95.0) * (uIsFlatWindow > 0.5 ? 0.24 : 0.68);
          float softboxDiag = smoothstep(0.84, 0.96, dot(R, normalize(vec3(0.32, 0.62, 0.72)))) * (uIsFlatWindow > 0.5 ? 0.14 : 0.30);

          float tirDark = (uIsFlatWindow > 0.5) ? 0.0 : smoothstep(0.55, 0.32, ndv) * smoothstep(0.05, 0.24, ndv) * 0.42;
          float lidRimBright = (uIsFlatWindow > 0.5) ? 0.0 : smoothstep(0.26, 0.03, ndv) * 0.34;

          vec3 backCol = mix(vec3(0.88, 0.91, 0.95), vec3(0.22, 0.25, 0.30), tirDark * uIsLight);
          backCol = mix(backCol, vec3(0.92, 0.95, 0.98), lidRimBright);
          backCol += vec3(1.0) * (specKey + specFill + softboxDiag);
          float backAlpha = clamp(max(tirDark * 0.65, (specKey + specFill + softboxDiag) * 0.75) + 0.04, 0.03, 0.78);

          if (uUseRefract < 0.5) {
            gl_FragColor = vec4(backCol, backAlpha);
            return;
          }

          float opticalPath = texture2D(uThicknessMap, screenUV).r;
          vec3 refrDir = refract(-vec3(0.0, 0.0, 1.0), VN, 1.0 / 1.585);
          float bendAmp = (uIsFlatWindow > 0.5) ? (0.0010 * uRefractScale) : ((0.0095 + opticalPath * 0.012) * uRefractScale);
          float dispSpread = (uIsFlatWindow > 0.5) ? 0.0 : 0.065;
          vec2 off = (VN.xy * 0.62 + refrDir.xy * 0.45) * bendAmp;

          vec2 uvR = clamp(screenUV + off * (1.0 - dispSpread), vec2(0.001), vec2(0.999));
          vec2 uvG = clamp(screenUV + off, vec2(0.001), vec2(0.999));
          vec2 uvB = clamp(screenUV + off * (1.0 + dispSpread), vec2(0.001), vec2(0.999));

          vec4 midG = texture2D(uMidMap, uvG);
          float bgAlpha = midG.a;
          vec3 refrCol = vec3(
            texture2D(uMidMap, uvR).r,
            midG.g,
            texture2D(uMidMap, uvB).b
          );

          if (uIsLight > 0.5) {
            refrCol *= (1.0 - tirDark * 0.68);
            refrCol = mix(refrCol, vec3(0.92, 0.95, 0.98), lidRimBright);
          } else {
            refrCol *= (1.0 - tirDark * 0.30);
            refrCol += vec3(0.75, 0.86, 0.98) * (tirDark * 0.38 + lidRimBright * 0.45);
          }

          vec3 refrFinal = refrCol + vec3(1.0) * (specKey + specFill + softboxDiag);
          float bgMix = smoothstep(0.05, 0.35, bgAlpha);
          vec3 outCol = mix(backCol, refrFinal, bgMix);
          float outAlpha = clamp(max(bgAlpha, backAlpha), 0.0, 1.0);
          gl_FragColor = vec4(outCol, outAlpha);
        }
      `,
    });
  }

  // 6. Dual-Sided Unprinted Shiny-Silver CD Metal Shader
  const cdMetalMat = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: true,
    uniforms: {
      uMatrixMap: { value: input.matrixMap },
      uIsLight: uIsLightShared,
      uL1: uLight1Dir,
      uL2: uLight2Dir,
      uL3: uLight3Dir,
      uRClamp: { value: CD_R_CLAMP },
      uRMirror: { value: CD_R_MIRROR },
      uRProg: { value: CD_R_PROG },
      uRData: { value: CD_R_DATA },
      uROuter: { value: CD_R_OUTER },
    },
    vertexShader: /* glsl */ `
      uniform float uROuter;
      varying vec2 vLP, vUv;
      varying vec3 vWN, vWP, vWR, vWU;
      void main() {
        vLP = position.xy;
        vUv = (position.xy / uROuter) * 0.5 + 0.5;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        vWN = normalize(mat3(modelMatrix) * normal);
        vWR = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vWU = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMatrixMap;
      uniform float uIsLight, uRClamp, uRMirror, uRProg, uRData;
      uniform vec3 uL1, uL2, uL3;
      varying vec2 vLP, vUv;
      varying vec3 vWN, vWP, vWR, vWU;

      vec3 spectralRGB(float wl) {
        float r = exp(-pow((wl - 615.0) / 62.0, 2.0)) * 1.05 + exp(-pow((wl - 418.0) / 28.0, 2.0)) * 0.42;
        float g = exp(-pow((wl - 540.0) / 56.0, 2.0)) * 1.02;
        float b = exp(-pow((wl - 462.0) / 48.0, 2.0)) * 1.05;
        float vis = smoothstep(375.0, 415.0, wl) * (1.0 - smoothstep(665.0, 715.0, wl));
        return clamp(vec3(r, g, b) * vis, 0.0, 1.0);
      }

      vec3 evalGrating(vec3 L, vec3 V, vec3 N, vec3 T, vec3 Rad, float pitMask, float rainbowAmp, float intensity) {
        vec3 H = normalize(L + V);
        float ndl = max(dot(N, L), 0.0);
        float ndh = max(dot(N, H), 0.0);
        float tdh = dot(T, H);
        float grooveAlign = exp(-(tdh * tdh) / 0.018);
        float wideFan = exp(-(tdh * tdh) / 0.075);
        float sinSum = abs(dot(Rad, L) + dot(Rad, V));
        vec3 diffCol = spectralRGB(800.0 * sinSum) * 1.12 + spectralRGB(533.0 * sinSum) * 0.52 + spectralRGB(1600.0 * sinSum) * 0.88;
        float anisoSpec = pow(max(1.0 - abs(tdh), 0.0), 22.0) * pow(ndh, 3.8) * 0.90;
        float mirrorSpec = pow(ndh, 130.0) * 1.10;
        return (vec3(0.96, 0.97, 1.0) * (mirrorSpec + anisoSpec * pitMask)
              + diffCol * (grooveAlign * 0.70 + wideFan * 0.35) * pitMask * rainbowAmp) * (0.30 + 0.70 * ndl) * intensity;
      }

      void main() {
        float r = length(vLP);
        if (r < uRClamp || r > uRData) discard;
        bool isTop = gl_FrontFacing;
        vec3 N = normalize(vWN);
        if (!isTop) N = -N;
        vec3 V = normalize(cameraPosition - vWP);
        float ndv = clamp(dot(N, V), 0.0, 1.0);

        vec2 lRad = normalize(vLP + vec2(1e-5));
        vec2 lTan = vec2(-lRad.y, lRad.x);
        vec3 Rad = normalize(lRad.x * vWR + lRad.y * vWU);
        vec3 T   = normalize(lTan.x * vWR + lTan.y * vWU);

        float inData = smoothstep(uRMirror - 0.005, uRMirror + 0.007, r);
        float inLead = smoothstep(uRProg - 0.007, uRProg + 0.007, r);
        float pitMask = inData * (1.0 - inLead * 0.24);

        vec3 R = reflect(-V, N);
        float sg = 0.5 + 0.5 * R.y;
        vec3 envLight = mix(vec3(0.68, 0.71, 0.75), vec3(0.95, 0.96, 0.98), smoothstep(0.15, 0.85, sg));
        envLight = mix(envLight, vec3(0.38, 0.41, 0.46), exp(-pow((R.y + 0.14) * 3.8, 2.0)) * 0.36);
        vec3 envDark = mix(vec3(0.20, 0.22, 0.26), vec3(0.80, 0.84, 0.90), smoothstep(0.2, 0.85, sg));
        vec3 baseMetal = mix(envDark, envLight, uIsLight);

        if (isTop) {
          vec3 clampSatin = mix(vec3(0.56, 0.58, 0.62), vec3(0.74, 0.76, 0.80), smoothstep(0.1, 0.9, sg));
          baseMetal = mix(clampSatin, baseMetal * vec3(0.99, 0.985, 0.975), inData);
        } else {
          baseMetal *= mix(1.06, mix(0.92, 0.98, inLead), inData);
        }
        baseMetal += vec3(sin(r * 520.0) * (isTop ? 0.007 : 0.012) * inData);

        float rAmp = isTop ? 0.34 : 1.05;
        vec3 diff = evalGrating(uL1, V, N, T, Rad, pitMask, rAmp, 1.00)
                  + evalGrating(uL2, V, N, T, Rad, pitMask, rAmp, 0.72)
                  + evalGrating(uL3, V, N, T, Rad, pitMask, rAmp, 0.42);
        vec3 col = mix(baseMetal, vec3(0.96, 0.98, 1.0), pow(1.0 - ndv, 3.2) * 0.42) + diff;

        col *= (1.0 - exp(-pow((r - uRMirror) / 0.0038, 2.0)) * 0.42 - exp(-pow((r - uRProg) / 0.0038, 2.0)) * (isTop ? 0.10 : 0.22));
        if (!isTop) {
          vec4 bc = texture2D(uMatrixMap, vec2(vUv.x, 1.0 - vUv.y));
          col = mix(col, bc.rgb * (0.35 + 0.65 * uIsLight), bc.a * (1.0 - inData) * 0.92);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // 7. Booklet Front Cover Shader (蓋リム影＆4タブ影)
  const bookletFrontMat = new ShaderMaterial({
    uniforms: {
      uMap: { value: input.jacketMap },
      uKeyDir: uLight1Dir,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWN, vLK;
      uniform vec3 uKeyDir;
      void main() {
        vUv = uv;
        vWN = normalize(mat3(modelMatrix) * normal);
        vec3 wr = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
        vec3 wu = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        vLK = vec3(dot(uKeyDir, wr), dot(uKeyDir, wu), dot(uKeyDir, vWN));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uKeyDir;
      varying vec2 vUv;
      varying vec3 vWN, vLK;
      float tabSh(vec2 uv, vec2 tc, vec2 off) {
        vec2 d = (uv - (tc + off)) / vec2(0.055, 0.025);
        return smoothstep(1.3, 0.1, dot(d, d));
      }
      void main() {
        vec3 art = texture2D(uMap, vUv).rgb;
        vec2 off = -normalize(vLK.xy + vec2(0.001)) * 0.012;
        float shRim = max(
          max(smoothstep(0.052, 0.0, 1.0 - vUv.y) * 0.24, smoothstep(0.052, 0.0, vUv.y) * 0.30),
          max(smoothstep(0.045, 0.0, 1.0 - vUv.x) * 0.24, smoothstep(0.062, 0.0, vUv.x) * 0.36)
        );
        float shT = max(
          max(tabSh(vUv, vec2(0.28, 0.965), off), tabSh(vUv, vec2(0.76, 0.965), off)),
          max(tabSh(vUv, vec2(0.28, 0.035), off), tabSh(vUv, vec2(0.76, 0.035), off))
        );
        float dark = clamp(shRim + shT * 0.42, 0.0, 0.56);
        float diff = 0.93 + 0.14 * clamp(dot(normalize(vWN), uKeyDir), 0.0, 1.0);
        gl_FragColor = vec4(art * (1.0 - dark * 0.58) * mix(vec3(1.0), vec3(0.86, 0.90, 0.96), dark * 0.30) * diff, 1.0);
      }
    `,
  });

  // 8. Obi Right-Edge Subtle Drop Shadow
  const obiShadowMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        float a = smoothstep(1.0, 0.0, vUv.x) * 0.22;
        gl_FragColor = vec4(0.06, 0.08, 0.12, a);
      }
    `,
  });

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
      uIsLightShared.value = isLight ? 1.0 : 0.0;
    },
    setUseCdRefract(use: boolean) {
      const v = use ? 1.0 : 0.0;
      const flatU = cdPolyFlatMat.uniforms.uUseRefract;
      const edgeU = cdPolyEdgeMat.uniforms.uUseRefract;
      if (flatU) {
        flatU.value = v;
      }
      if (edgeU) {
        edgeU.value = v;
      }
    },
    setUseLidRefract(use: boolean) {
      const v = use ? 1.0 : 0.0;
      const paneU = lidPaneMat.uniforms.uUseRefract;
      const rimU = lidRimMat.uniforms.uUseRefract;
      if (paneU) {
        paneU.value = v;
      }
      if (rimU) {
        rimU.value = v;
      }
    },
    setResolution(width: number, height: number) {
      opticalResolution.set(width, height);
    },
    setJacketMap(nextTexture) {
      const mapU = bookletFrontMat.uniforms.uMap;
      if (mapU) {
        mapU.value = nextTexture;
      }
    },
    dispose() {
      for (const m of allMaterials) {
        m.dispose();
      }
    },
  };
}
