import type { Camera, Color, Material, Scene, Texture, Vector2, WebGLRenderTarget } from "three";

/**
 * WebGLRenderer と WebGPURenderer の両方が満たす、マルチパス屈折描画用の最小インターフェース。
 * app-core は three/webgpu に直接依存せず、この契約を通じてオフスクリーンパスを回す。
 */
export interface BlindCdRenderHost {
  getClearColor(target: Color): Color;
  getClearAlpha(): number;
  setClearColor(color: Color | number, alpha?: number): void;
  setRenderTarget(renderTarget: WebGLRenderTarget | null): void;
  clear(color?: boolean, depth?: boolean, stencil?: boolean): void;
  render(scene: Scene, camera: Camera): void;
}

/** PremiumCDCase の光学シェーダー群を作るための入力。 */
export interface BlindCdCaseMaterialsInput {
  cdBgMap: Texture;
  midMap: Texture;
  lidThicknessMap: Texture;
  matrixMap: Texture;
  jacketMap: Texture;
  resolution: Vector2;
  isLightStudio: boolean;
}

/**
 * PremiumCDCase が使う全光学マテリアルと、その動的ユニフォーム更新口。
 * WebGLRenderer には GLSL 版（blind-cd-asset-glsl.ts）、WebGPURenderer には TSL 版（blind-cd-asset-tsl.ts）を渡す。
 */
export interface BlindCdCaseMaterialSet {
  lidThicknessMat: Material;
  basePlateMat: Material;
  baseWallMat: Material;
  trayDeckMat: Material;
  trayEdgeMat: Material;
  trayHubMat: Material;
  smokedTrayMat: Material;
  trayCdShadowMat: Material;
  cdMetalMat: Material;
  cdPolyFlatMat: Material;
  cdPolyEdgeMat: Material;
  bookletFrontMat: Material;
  lidPaneMat: Material;
  lidRimMat: Material;
  obiShadowMat: Material;
  setIsLightStudio: (isLight: boolean) => void;
  setUseCdRefract: (use: boolean) => void;
  setUseLidRefract: (use: boolean) => void;
  setResolution: (width: number, height: number) => void;
  setJacketMap: (texture: Texture) => void;
  dispose: () => void;
}

export type BlindCdCaseMaterialsFactory = (
  input: BlindCdCaseMaterialsInput,
) => BlindCdCaseMaterialSet;
