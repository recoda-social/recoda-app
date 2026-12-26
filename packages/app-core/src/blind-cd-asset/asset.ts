import {
  BackSide,
  Color,
  FrontSide,
  Group,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from "three";
import type { BufferGeometry, Camera, Material, Scene } from "three";
import type { BlindCDPartMode, BlindCDStage } from "../blind-cd.ts";
import type { BlindCdCanvasTexture, BlindCdDraw, BlindCdTextureFactory } from "./canvas.ts";
import {
  getSharedPremiumCaseGeometries,
  PREMIUM_CD_CASE_DIMS,
  PREMIUM_CD_CASE_LAYOUT,
} from "./case-geometry.ts";
import {
  BLIND_CD_ENVELOPE_SIZE,
  createPillowyEnvelopeGeometry,
  updateSealGeometry,
} from "./geometry.ts";
import type { BlindCDLabelStyle, BlindCDProps } from "./props.ts";
import type { BlindCdCaseMaterialsFactory, BlindCdRenderHost } from "./shaders.ts";
import {
  BLIND_CD_TEXTURE_SIZES,
  drawEnvelopeBack,
  drawEnvelopeFront,
  drawHypeSticker,
  drawJacketCover,
  drawMatrixBarcode,
  drawObiBack,
  drawObiFront,
  drawObiSpine,
  drawSealSticker,
  getPaperGrainTextures,
} from "./textures.ts";

export interface BlindCDAssetInstance<TImage> {
  root: Group;
  envelopeGroup: Group;
  sealGroup: Group;
  jewelCaseGroup: Group;
  setStage: (stage: BlindCDStage) => void;
  setPart: (part: BlindCDPartMode) => void;
  setLabelStyle: (style: BlindCDLabelStyle) => void;
  setIsLightStudio: (isLight: boolean) => void;
  setSmokedTray: (smoked: boolean) => void;
  setManualSealPeel: (progress: number | null, bias?: number) => void;
  updateProps: (nextProps: Partial<BlindCDProps<TImage>>) => void;
  update: (deltaSeconds: number) => void;
  getStage: () => BlindCDStage;
  getPart: () => BlindCDPartMode;
  setRefractionSize: (width: number, height: number, dpr?: number) => void;
  /** 初回表示前に全光学シェーダーと FBO パスを 1 回だけ事前コンパイルし、開封時のラグを防ぐ。 */
  warmupRefraction: (renderer: BlindCdRenderHost, scene: Scene, camera: Camera) => void;
  renderWithRefraction: (renderer: BlindCdRenderHost, scene: Scene, camera: Camera) => void;
  /** 描いたテクスチャがすべて入ると解決する。初めの 1 枚を見せる前に待つと、黒いテクスチャが映らない。 */
  whenReady: () => Promise<void>;
  dispose: () => void;
}

export type BlindCdAssetOptions<TImage> = {
  /** 2D キャンバスからテクスチャを作るプラットフォームごとの実装。 */
  textures: BlindCdTextureFactory<TImage>;
  /** 封筒の前面の下地にするクラフト紙の画像（envelope_blank_sticker.jpg）。読み込めなければ null。 */
  envelopeBaseImage: TImage | null;
  props: BlindCDProps<TImage>;
  /**
   * 透明ジュエルケース・CD ポリカーボネート・金属層の光学シェーダー群を作るファクトリ。
   * WebGLRenderer は GLSL 版（app-core/blind-cd-asset-glsl）、
   * WebGPURenderer は TSL 版（app-core/blind-cd-asset-tsl）を渡す。
   */
  createCaseMaterials: BlindCdCaseMaterialsFactory;
  /**
   * 開封後（段階 2）の並べ方。
   * - "stacked"（既定）: CD ケースを封筒の上に出し、封筒の感想全体を見せる。
   * - "front": 引き抜いた CD ケースを封筒の手前へ回し、感想の 1 行目がぎりぎり見える高さまで下ろす。縦が狭い画面向け。
   */
  unsealLayout?: BlindCdUnsealLayout;
  /**
   * 封筒の前面（感想のシート）のテクスチャを何倍の画素で描くか（既定は 1）。
   * 封筒を画面いっぱいに大きく見せる場面で、感想の文字をにじませないために上げる。
   */
  reviewTextureScale?: number;
  /** ライトスタジオ調の光学反射（既定: true）。 */
  isLightStudio?: boolean;
  /** スモークトレイ表示（既定: false）。 */
  smokedTray?: boolean;
};

export type BlindCdUnsealLayout = "stacked" | "front";

/** CD ケースの高さの半分（ワールド単位）。 */
const CASE_HALF_HEIGHT = PREMIUM_CD_CASE_DIMS.H / 2;
/** CD ケースの下端が封筒の口を抜けきる、ケースと封筒の中心の差。 */
const CASE_CLEAR_SEPARATION = 3.3;
/** 引き抜くときに目指す中心の差。抜けきる差より少し大きくして、近づき方が遅くなる前に抜けきらせる。 */
const CASE_LIFT_SEPARATION = 3.42;

/**
 * "front" の開封後の位置。封筒の前面の感想は、1 行目の上端が封筒の中心から約 0.70〜0.72 上にある
 * （drawEnvelopeFront の文字組み。6〜7 行の感想）。ケースの下端をそれより少し上の 0.75 に置く。
 */
const FRONT_LAYOUT = {
  envY: -1.0,
  caseBottomAboveEnvelope: 0.75,
  /** 封筒の前面のふくらみ（約 0.23）とケースの厚みの半分（0.12）より手前。 */
  caseZ: 0.46,
};

/** 2D キャンバスのテクスチャを作り、Web の CanvasTexture と同じ色空間と異方性フィルタを設定する。 */
function createCanvasTexture<TImage>(
  factory: BlindCdTextureFactory<TImage>,
  size: { width: number; height: number },
  draw: BlindCdDraw<TImage>,
  scale = 1,
  anisotropy = 8,
): BlindCdCanvasTexture<TImage> {
  const canvasTexture = factory.create(size.width, size.height, draw, scale);
  canvasTexture.texture.colorSpace = SRGBColorSpace;
  canvasTexture.texture.anisotropy = anisotropy;
  return canvasTexture;
}

/** 当たり判定に使う、封筒の面の粗い形状の分割数。描画用（48×44）の 1/9 ほどの三角形で済む。 */
const ENVELOPE_HIT_SEGMENTS = { width: 16, height: 14 };

/**
 * メッシュのレイキャストだけを粗い形状で行う。描画は細かい形状のまま。
 * 描画用の封筒は三角形が多く、指が動くたびに全部を調べると、モバイルの JS（Hermes）では 1 回 50ms 近くかかる。
 */
function raycastWithCoarseGeometry(mesh: Mesh, coarse: BufferGeometry): void {
  const proxy = new Mesh(coarse, mesh.material);
  mesh.raycast = (raycaster, intersects) => {
    proxy.material = mesh.material;
    proxy.matrixWorld.copy(mesh.matrixWorld);
    const start = intersects.length;
    proxy.raycast(raycaster, intersects);
    for (const hit of intersects.slice(start)) {
      hit.object = mesh;
    }
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function disposeMaterial(material: Material): void {
  if ("map" in material && material.map instanceof Texture) {
    material.map.dispose();
  }
  material.dispose();
}

/**
 * ブラインド CD の 3D アセット（封筒、封緘シール、軽量統合ジュエルケース、無地シルバー CD、Recoda 細帯）を作る。
 * Web（GLSL）とモバイル（TSL）で同じ形状・テクスチャ・アニメーション・マルチパス屈折構成を共有する。
 */
export function createBlindCDAsset<TImage>({
  textures,
  envelopeBaseImage,
  props: initialProps,
  createCaseMaterials,
  unsealLayout = "stacked",
  reviewTextureScale = 1,
  isLightStudio = true,
  smokedTray: initialSmokedTray = false,
}: BlindCdAssetOptions<TImage>): BlindCDAssetInstance<TImage> {
  let props: BlindCDProps<TImage> = {
    brandLabel: "Recoda",
    labelStyle: "obi",
    ...initialProps,
  };
  let smokedTray = initialSmokedTray;

  const root = new Group();
  root.name = "BlindCDAssetRoot";

  const envW = BLIND_CD_ENVELOPE_SIZE.width;
  const envH = BLIND_CD_ENVELOPE_SIZE.height;
  const sizes = BLIND_CD_TEXTURE_SIZES;

  // 2D キャンバス製テクスチャ群
  const envFrontTexture = createCanvasTexture(
    textures,
    sizes.envelopeFront,
    (ctx) => drawEnvelopeFront(ctx, envelopeBaseImage, props),
    reviewTextureScale,
  );
  const envBackTexture = createCanvasTexture(textures, sizes.envelopeBack, (ctx) =>
    drawEnvelopeBack(ctx, props),
  );
  const sealTexture = createCanvasTexture(textures, sizes.sealSticker, (ctx) =>
    drawSealSticker(ctx, props),
  );
  const matrixTexture = createCanvasTexture(
    textures,
    sizes.matrixBarcode,
    (ctx) => drawMatrixBarcode(ctx),
    1,
    4,
  );
  let hypeStickerDrawn = (props.labelStyle ?? "obi") === "sticker";
  const hypeStickerTexture = createCanvasTexture(
    textures,
    sizes.hypeSticker,
    hypeStickerDrawn ? (ctx) => drawHypeSticker(ctx, props) : () => undefined,
    1,
    4,
  );
  const obiFrontTexture = createCanvasTexture(
    textures,
    sizes.obiFront,
    (ctx) => drawObiFront(ctx, props),
    1,
    4,
  );
  const obiSpineTexture = createCanvasTexture(
    textures,
    sizes.obiSpine,
    (ctx) => drawObiSpine(ctx, props),
    1,
    4,
  );
  const obiBackTexture = createCanvasTexture(
    textures,
    sizes.obiBack,
    (ctx) => drawObiBack(ctx, props),
    1,
    4,
  );
  const jacketTexture = createCanvasTexture(
    textures,
    sizes.jacketCover,
    (ctx) => drawJacketCover(ctx, props),
    1,
    4,
  );

  // 1. Pillowy Top-Opening Envelope
  const envelopeGroup = new Group();
  envelopeGroup.name = "Envelope";

  const paperGrain = getPaperGrainTextures();

  const envFrontMat = new MeshStandardMaterial({
    map: envFrontTexture.texture,
    normalMap: paperGrain.normalMap,
    normalScale: new Vector2(0.45, 0.45),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
    side: FrontSide,
  });
  const envBackMat = new MeshStandardMaterial({
    map: envBackTexture.texture,
    normalMap: paperGrain.normalMap,
    normalScale: new Vector2(0.45, 0.45),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.94,
    metalness: 0.02,
    side: FrontSide,
  });
  const envInnerMat = new MeshStandardMaterial({
    color: 0x3f_24_25,
    roughness: 0.96,
    metalness: 0.0,
    side: BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const frontSheetGeom = createPillowyEnvelopeGeometry(envW, envH, 1);
  const backSheetGeom = createPillowyEnvelopeGeometry(envW, envH, -1);
  const frontInnerGeom = createPillowyEnvelopeGeometry(envW, envH, 1, undefined, 0.004);
  const backInnerGeom = createPillowyEnvelopeGeometry(envW, envH, -1, undefined, 0.004);

  const frontHitGeom = createPillowyEnvelopeGeometry(envW, envH, 1, ENVELOPE_HIT_SEGMENTS);
  const backHitGeom = createPillowyEnvelopeGeometry(envW, envH, -1, ENVELOPE_HIT_SEGMENTS);

  const envFrontMesh = new Mesh(frontSheetGeom, envFrontMat);
  envFrontMesh.name = "EnvelopeFront";
  const envFrontInnerMesh = new Mesh(frontInnerGeom, envInnerMat);
  envFrontInnerMesh.name = "EnvelopeFrontInner";
  envelopeGroup.add(envFrontMesh, envFrontInnerMesh);

  const envBackMesh = new Mesh(backSheetGeom, envBackMat);
  envBackMesh.name = "EnvelopeBack";
  const envBackInnerMesh = new Mesh(backInnerGeom, envInnerMat);
  envBackInnerMesh.name = "EnvelopeBackInner";
  envelopeGroup.add(envBackMesh, envBackInnerMesh);

  raycastWithCoarseGeometry(envFrontMesh, frontHitGeom);
  raycastWithCoarseGeometry(envFrontInnerMesh, frontHitGeom);
  raycastWithCoarseGeometry(envBackMesh, backHitGeom);
  raycastWithCoarseGeometry(envBackInnerMesh, backHitGeom);

  // Top Peelable Sealing Tape（斜めめくりが滑らかになるよう横方向の分割数を増やす）
  const sealGeom = new PlaneGeometry(0.48, 1.0, 12, 36);
  updateSealGeometry(sealGeom, 0, envH);
  const sealFrontMat = new MeshStandardMaterial({
    map: sealTexture.texture,
    normalMap: paperGrain.normalMap,
    normalScale: new Vector2(0.24, 0.24),
    roughnessMap: paperGrain.roughnessMap,
    roughness: 0.8,
    metalness: 0.02,
    transparent: true,
    opacity: 1,
    side: FrontSide,
  });
  const sealGlueMat = new MeshStandardMaterial({
    color: 0xe6_dc_c8,
    roughness: 0.55,
    metalness: 0.05,
    transparent: true,
    opacity: 1,
    side: BackSide,
  });
  const sealGroup = new Group();
  sealGroup.name = "SealSticker";
  const sealFrontMesh = new Mesh(sealGeom, sealFrontMat);
  sealFrontMesh.name = "SealStickerFront";
  const sealBackMesh = new Mesh(sealGeom, sealGlueMat);
  sealBackMesh.name = "SealStickerGlue";
  sealGroup.add(sealFrontMesh, sealBackMesh);
  envelopeGroup.add(sealGroup);
  root.add(envelopeGroup);

  // 2. Adaptive Multi-Stage Optical Render Targets (WebGL / WebGPU 共通)
  // cdBgRT / midRT は 4x MSAA を有効にし、ケースを傾けたときの前面蓋越しエッジのジャギーを防ぐ
  const initialRtW = 512;
  const initialRtH = 512;
  const msaaRtOpts = {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    format: RGBAFormat,
    samples: 4,
  };
  const thicknessRtOpts = {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    format: RGBAFormat,
  };
  const cdBgRT = new WebGLRenderTarget(initialRtW, initialRtH, msaaRtOpts);
  const midRT = new WebGLRenderTarget(initialRtW, initialRtH, msaaRtOpts);
  const lidThicknessRT = new WebGLRenderTarget(initialRtW >> 1, initialRtH >> 1, thicknessRtOpts);
  const opticalResolution = new Vector2(initialRtW, initialRtH);

  // 3. Lightweight Merged Premium CD Case + Unprinted Silver CD + Recoda Slim Obi
  const caseMaterials = createCaseMaterials({
    cdBgMap: cdBgRT.texture,
    midMap: midRT.texture,
    lidThicknessMap: lidThicknessRT.texture,
    matrixMap: matrixTexture.texture,
    jacketMap: jacketTexture.texture,
    resolution: opticalResolution,
    isLightStudio,
  });

  const caseGeoms = getSharedPremiumCaseGeometries();
  const { WELL_X, CD_THICK } = PREMIUM_CD_CASE_DIMS;
  const { lidCenterX, lidZ, cdZ, obiFrontW, obiBackW, obiFrontZ, obiBackZ, obiSpineX } =
    PREMIUM_CD_CASE_LAYOUT;

  const jewelCaseGroup = new Group();
  jewelCaseGroup.name = "JewelCase";

  const mBasePlate = new Mesh(caseGeoms.basePlate, caseMaterials.basePlateMat);
  mBasePlate.name = "JewelCaseBasePlate";
  mBasePlate.renderOrder = 10;

  const mBaseWall = new Mesh(caseGeoms.baseWall, caseMaterials.baseWallMat);
  mBaseWall.name = "JewelCaseBaseWall";
  mBaseWall.renderOrder = 12;

  const mTrayDeck = new Mesh(caseGeoms.trayDeck, caseMaterials.trayDeckMat);
  mTrayDeck.name = "JewelCaseTrayDeck";
  mTrayDeck.renderOrder = 20;

  const mTrayEdge = new Mesh(caseGeoms.trayEdge, caseMaterials.trayEdgeMat);
  mTrayEdge.name = "JewelCaseTrayEdge";
  mTrayEdge.renderOrder = 23;

  const mTrayCdShadow = new Mesh(caseGeoms.trayCdShadow, caseMaterials.trayCdShadowMat);
  mTrayCdShadow.name = "JewelCaseTrayCdShadow";
  mTrayCdShadow.position.set(WELL_X, 0, -0.044);
  mTrayCdShadow.renderOrder = 24;

  const mTrayHub = new Mesh(caseGeoms.trayHub, caseMaterials.trayHubMat);
  mTrayHub.name = "JewelCaseTrayHub";
  mTrayHub.renderOrder = 38;

  const mCdMetal = new Mesh(caseGeoms.cdMetal, caseMaterials.cdMetalMat);
  mCdMetal.name = "JewelCaseCdMetal";
  mCdMetal.position.set(WELL_X, 0, cdZ + CD_THICK / 2 - 0.003);
  mCdMetal.renderOrder = 29;

  const mCdPoly = new Mesh(caseGeoms.cdPoly, caseMaterials.cdPolyFlatMat);
  mCdPoly.name = "JewelCaseCdPoly";
  mCdPoly.position.set(WELL_X, 0, cdZ);
  mCdPoly.renderOrder = 32;

  const mCdEdge = new Mesh(caseGeoms.cdEdge, caseMaterials.cdPolyEdgeMat);
  mCdEdge.name = "JewelCaseCdEdge";
  mCdEdge.renderOrder = 33;

  const mJacket = new Mesh(caseGeoms.jacket, caseMaterials.bookletFrontMat);
  mJacket.name = "JewelCaseJacket";
  mJacket.position.set(lidCenterX + 0.02, 0, lidZ + 0.02);
  mJacket.visible = Boolean(props.jacketImg);
  mJacket.renderOrder = 45;

  const mLidPane = new Mesh(caseGeoms.lidPane, caseMaterials.lidPaneMat);
  mLidPane.name = "JewelCaseLidPane";
  mLidPane.position.set(lidCenterX, 0, lidZ + 0.042);
  mLidPane.layers.enable(1);
  mLidPane.renderOrder = 60;

  const mLidRim = new Mesh(caseGeoms.lidRim, caseMaterials.lidRimMat);
  mLidRim.name = "JewelCaseLidRim";
  mLidRim.layers.enable(1);
  mLidRim.renderOrder = 61;

  // Hype Sticker
  const stickerMat = new MeshStandardMaterial({
    map: hypeStickerTexture.texture,
    transparent: true,
    roughness: 0.42,
    metalness: 0.02,
  });
  const mHypeSticker = new Mesh(caseGeoms.hypeSticker, stickerMat);
  mHypeSticker.name = "JewelCaseHypeSticker";
  mHypeSticker.position.set(lidCenterX - 0.68, -0.82, lidZ + 0.056);
  mHypeSticker.rotation.z = -0.026;
  mHypeSticker.renderOrder = 72;

  // 3D U-Wrapped Recoda Slim Obi Strip
  const obiGroup = new Group();
  obiGroup.name = "JapaneseObiStrip";

  const obiFrontMat = new MeshStandardMaterial({
    map: obiFrontTexture.texture,
    roughness: 0.74,
    metalness: 0.01,
  });
  const obiSpineMat = new MeshStandardMaterial({
    map: obiSpineTexture.texture,
    roughness: 0.74,
    metalness: 0.01,
  });
  const obiBackMat = new MeshStandardMaterial({
    map: obiBackTexture.texture,
    roughness: 0.74,
    metalness: 0.01,
  });

  const mObiFront = new Mesh(caseGeoms.obiFront, obiFrontMat);
  mObiFront.name = "ObiFront";
  mObiFront.position.set(obiSpineX + obiFrontW / 2, 0, obiFrontZ);
  mObiFront.renderOrder = 72;

  const mObiSpine = new Mesh(caseGeoms.obiSpine, obiSpineMat);
  mObiSpine.name = "ObiSpine";
  mObiSpine.rotation.y = -Math.PI / 2;
  mObiSpine.position.set(obiSpineX, 0, (obiFrontZ + obiBackZ) / 2);
  mObiSpine.renderOrder = 72;

  const mObiBack = new Mesh(caseGeoms.obiBack, obiBackMat);
  mObiBack.name = "ObiBack";
  mObiBack.rotation.y = Math.PI;
  mObiBack.position.set(obiSpineX + obiBackW / 2, 0, obiBackZ);
  mObiBack.renderOrder = 72;

  const mObiShadow = new Mesh(caseGeoms.obiShadow, caseMaterials.obiShadowMat);
  mObiShadow.name = "ObiShadow";
  mObiShadow.position.set(obiSpineX + obiFrontW + 0.02, 0, obiFrontZ - 0.002);
  mObiShadow.renderOrder = 71;

  obiGroup.add(mObiFront, mObiSpine, mObiBack, mObiShadow);

  jewelCaseGroup.add(
    mBasePlate,
    mBaseWall,
    mTrayDeck,
    mTrayEdge,
    mTrayCdShadow,
    mTrayHub,
    mCdMetal,
    mCdPoly,
    mCdEdge,
    mJacket,
    mLidPane,
    mLidRim,
    mHypeSticker,
    obiGroup,
  );
  jewelCaseGroup.position.set(0, 0.04, 0);
  jewelCaseGroup.visible = false;
  root.add(jewelCaseGroup);

  const trayMeshes = [mTrayDeck, mTrayEdge, mTrayHub] as const;
  const trayOrigMats = [
    caseMaterials.trayDeckMat,
    caseMaterials.trayEdgeMat,
    caseMaterials.trayHubMat,
  ] as const;

  function applySmokedTray(v: boolean): void {
    smokedTray = v;
    for (const [i, mesh] of trayMeshes.entries()) {
      const orig = trayOrigMats[i];
      if (orig) {
        mesh.material = smokedTray ? caseMaterials.smokedTrayMat : orig;
      }
    }
  }
  if (smokedTray) {
    applySmokedTray(true);
  }

  function applyLabelStyle(style: BlindCDLabelStyle): void {
    props.labelStyle = style;
    if (style === "sticker" && !hypeStickerDrawn) {
      hypeStickerDrawn = true;
      hypeStickerTexture.redraw((ctx) => drawHypeSticker(ctx, props));
    }
    mHypeSticker.visible = style === "sticker";
    obiGroup.visible = style === "obi";
  }
  applyLabelStyle(props.labelStyle ?? "obi");

  // 4. Animation Controller (0: SEALED -> 1: UNSEALED -> 2: REVEALED)
  let currentStage: BlindCDStage = 0;
  let currentPart: BlindCDPartMode = "all";
  let manualSealPeel: number | null = null;
  let manualSealBias = 0;
  let sealBiasCurrent = 0;

  const anim = {
    envX: 0,
    envY: 0,
    envZ: 0,
    envRotX: 0,
    envRotY: 0,
    sealPeel: 0,
    sealPeelCurrent: 0,
    caseX: 0,
    caseY: 0.04,
    caseZ: 0,
  };

  function syncTargets(): void {
    if (currentPart === "envelope") {
      envelopeGroup.visible = true;
      jewelCaseGroup.visible = false;
      Object.assign(anim, {
        envX: 0,
        envY: 0,
        envZ: 0,
        envRotX: 0,
        envRotY: 0,
        sealPeel: currentStage >= 1 ? 1 : 0,
      });
      return;
    }
    if (currentPart === "case" || currentPart === "cd" || currentPart === "player") {
      envelopeGroup.visible = false;
      jewelCaseGroup.visible = true;
      Object.assign(anim, {
        caseX: 0,
        caseY: 0,
        caseZ: 0,
      });
      return;
    }

    envelopeGroup.visible = true;
    if (currentStage === 0) {
      Object.assign(anim, {
        envX: 0,
        envY: 0,
        envZ: 0,
        envRotX: 0,
        envRotY: 0,
        sealPeel: 0,
        caseX: 0,
        caseY: 0.04,
        caseZ: 0,
      });
    } else if (currentStage === 1) {
      Object.assign(anim, {
        envX: 0,
        envY: 0,
        envZ: 0,
        envRotX: 0,
        envRotY: 0,
        sealPeel: 1,
        caseX: 0,
        caseY: 0.04,
        caseZ: 0,
      });
    } else if (unsealLayout === "front") {
      Object.assign(anim, {
        envX: 0,
        envY: FRONT_LAYOUT.envY,
        envZ: 0,
        envRotX: 0,
        envRotY: 0,
        sealPeel: 1,
        caseX: 0,
        caseY: FRONT_LAYOUT.envY + FRONT_LAYOUT.caseBottomAboveEnvelope + CASE_HALF_HEIGHT,
        caseZ: FRONT_LAYOUT.caseZ,
      });
    } else {
      // CD ケースを上へ配置し、下の封筒に書かれた感想全体も遮られず見える位置にする
      Object.assign(anim, {
        envX: 0,
        envY: -1.78,
        envZ: -0.25,
        envRotX: 0.06,
        envRotY: 0,
        sealPeel: 1,
        caseX: 0,
        caseY: 1.55,
        caseZ: 0.26,
      });
    }
  }
  syncTargets();

  function updateProps(nextProps: Partial<BlindCDProps<TImage>>): void {
    props = { ...props, ...nextProps };
    envFrontTexture.redraw((ctx) => drawEnvelopeFront(ctx, envelopeBaseImage, props));
    envBackTexture.redraw((ctx) => drawEnvelopeBack(ctx, props));
    sealTexture.redraw((ctx) => drawSealSticker(ctx, props));

    if (
      nextProps.title !== undefined ||
      nextProps.artist !== undefined ||
      nextProps.brandLabel !== undefined ||
      nextProps.catalogNo !== undefined
    ) {
      if (hypeStickerDrawn) {
        hypeStickerTexture.redraw((ctx) => drawHypeSticker(ctx, props));
      }
      obiFrontTexture.redraw((ctx) => drawObiFront(ctx, props));
      obiSpineTexture.redraw((ctx) => drawObiSpine(ctx, props));
    }
    if (nextProps.barcodeDigits !== undefined) {
      obiBackTexture.redraw((ctx) => drawObiBack(ctx, props));
    }
    if (nextProps.labelStyle !== undefined) {
      applyLabelStyle(nextProps.labelStyle);
    }
    if (nextProps.jacketImg !== undefined) {
      if (props.jacketImg) {
        jacketTexture.redraw((ctx) => drawJacketCover(ctx, props));
        mJacket.visible = true;
      } else {
        mJacket.visible = false;
      }
    }
  }

  function setStage(stage: BlindCDStage): void {
    currentStage = stage;
    syncTargets();
  }

  function setPart(part: BlindCDPartMode): void {
    currentPart = part;
    syncTargets();
  }

  function setManualSealPeel(progress: number | null, bias = 0): void {
    manualSealPeel = progress === null ? null : Math.max(0, Math.min(1, progress));
    if (manualSealPeel !== null) {
      manualSealBias = Math.max(-1, Math.min(1, bias));
      anim.sealPeelCurrent = manualSealPeel;
      sealBiasCurrent = manualSealBias;
      updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
    }
  }

  function update(dt: number): void {
    const k = Math.min(1, dt * 5.6);

    // 1. 封緘シールを先に剥がし終える
    if (manualSealPeel !== null) {
      if (
        Math.abs(anim.sealPeelCurrent - manualSealPeel) > 0.0005 ||
        Math.abs(sealBiasCurrent - manualSealBias) > 0.0005
      ) {
        anim.sealPeelCurrent = manualSealPeel;
        sealBiasCurrent = manualSealBias;
        updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
      }
      const dragFade =
        manualSealPeel <= 0.78 ? 1 : Math.max(0.2, 1 - (manualSealPeel - 0.78) / 0.25);
      sealFrontMat.opacity = dragFade;
      sealGlueMat.opacity = dragFade;
      sealGroup.visible = true;
    } else {
      const targetBias = anim.sealPeel === 0 ? 0 : manualSealBias;
      if (
        Math.abs(anim.sealPeelCurrent - anim.sealPeel) > 0.0005 ||
        Math.abs(sealBiasCurrent - targetBias) > 0.0005
      ) {
        anim.sealPeelCurrent = lerp(anim.sealPeelCurrent, anim.sealPeel, Math.min(1, dt * 7.2));
        sealBiasCurrent = lerp(sealBiasCurrent, targetBias, Math.min(1, dt * 7.2));
        updateSealGeometry(sealGeom, anim.sealPeelCurrent, envH, sealBiasCurrent);
      }
      const sealFade =
        anim.sealPeelCurrent <= 0.65 ? 1 : Math.max(0, 1 - (anim.sealPeelCurrent - 0.65) / 0.32);
      sealFrontMat.opacity = sealFade;
      sealGlueMat.opacity = sealFade;
      sealGroup.visible = sealFade > 0.01;
    }

    // 2. シールが十分剥がれるまで CD ケースの垂直取り出しを待つ
    const sealCleared = currentStage === 0 || anim.sealPeelCurrent >= 0.82;
    const targetEnvY = sealCleared ? anim.envY : 0;
    let targetCaseY = sealCleared ? anim.caseY : 0.04;
    const verticalSeparation = jewelCaseGroup.position.y - envelopeGroup.position.y;

    // 3. CD ケースの下端が封筒の上口を完全に抜けるまでは Z 軸移動と X 軸チルトを抑え、貫通を防ぐ
    let clearT =
      currentPart === "all" && currentStage >= 1 && currentStage <= 2
        ? Math.max(0, Math.min(1, (verticalSeparation - 3.22) / 0.24))
        : 1;
    let targetCaseZ = anim.caseZ * clearT;

    if (unsealLayout === "front" && currentPart === "all" && currentStage <= 2) {
      const wantFront = currentStage >= 2 && sealCleared;
      const caseZ = jewelCaseGroup.position.z;
      const clearOfMouth = verticalSeparation >= CASE_CLEAR_SEPARATION;
      clearT = 1;
      if (wantFront) {
        const inFront = caseZ >= FRONT_LAYOUT.caseZ - 0.08;
        if (!inFront) {
          targetCaseY = envelopeGroup.position.y + CASE_LIFT_SEPARATION;
        }
        targetCaseZ = inFront || clearOfMouth ? FRONT_LAYOUT.caseZ : 0;
      } else {
        const backInside = caseZ <= 0.04;
        if (!backInside) {
          targetCaseY = Math.max(targetCaseY, envelopeGroup.position.y + CASE_LIFT_SEPARATION);
        }
        targetCaseZ = backInside || clearOfMouth ? 0 : caseZ;
      }
    }

    envelopeGroup.position.x = lerp(envelopeGroup.position.x, anim.envX, k);
    envelopeGroup.position.y = lerp(envelopeGroup.position.y, targetEnvY, k);
    jewelCaseGroup.position.x = lerp(jewelCaseGroup.position.x, anim.caseX, k);
    jewelCaseGroup.position.y = lerp(jewelCaseGroup.position.y, targetCaseY, k);

    envelopeGroup.position.z = lerp(envelopeGroup.position.z, anim.envZ * clearT, k);
    envelopeGroup.rotation.x = lerp(envelopeGroup.rotation.x, anim.envRotX * clearT, k);
    envelopeGroup.rotation.y = lerp(envelopeGroup.rotation.y, anim.envRotY, k);
    jewelCaseGroup.position.z = lerp(jewelCaseGroup.position.z, targetCaseZ, k);

    // ケースが封筒内に完全に収まっている間（上端 y ≈ 1.46 < 親指くぼみ y ≈ 1.64）は非表示にし、
    // シール剥がしドラッグ中やティーザー中の FBO パスを 0 回にスキップする
    if (currentPart === "all") {
      const insideEnvelope =
        Math.abs(jewelCaseGroup.position.y - envelopeGroup.position.y - 0.04) < 0.04 &&
        Math.abs(jewelCaseGroup.position.z - envelopeGroup.position.z) < 0.04;
      jewelCaseGroup.visible = !insideEnvelope;
    }
  }

  function setRefractionSize(width: number, height: number, dpr = 1): void {
    // 画面キャンバスと同じネイティブ解像度（最大 3x）に揃え、屈折 FBO のダウンスケールによるガビガビを防ぐ
    const ratio = Math.min(Math.max(1, dpr), 3);
    const rtW = Math.max(2, Math.floor(width * ratio));
    const rtH = Math.max(2, Math.floor(height * ratio));
    cdBgRT.setSize(rtW, rtH);
    midRT.setSize(rtW, rtH);
    lidThicknessRT.setSize(Math.max(2, rtW >> 1), Math.max(2, rtH >> 1));
    opticalResolution.set(rtW, rtH);
    caseMaterials.setResolution(rtW, rtH);
  }

  const lidForward = new Vector3();
  const caseWorldPos = new Vector3();
  const camDir = new Vector3();
  const savedClearColor = new Color();

  function warmupRefraction(renderer: BlindCdRenderHost, scene: Scene, camera: Camera): void {
    const prevCaseVisible = jewelCaseGroup.visible;
    const prevJacketVisible = mJacket.visible;

    // 1. ジャケット無し状態で描画し、cdBgRT + midRT + lidThicknessRT と CD 屈折パイプラインを事前コンパイル
    jewelCaseGroup.visible = true;
    mJacket.visible = false;
    renderWithRefraction(renderer, scene, camera);

    // 2. ジャケット有り状態も 1 回通して bookletFrontMat を事前コンパイル
    mJacket.visible = true;
    renderWithRefraction(renderer, scene, camera);

    jewelCaseGroup.visible = prevCaseVisible;
    mJacket.visible = prevJacketVisible;
  }

  function renderWithRefraction(renderer: BlindCdRenderHost, scene: Scene, camera: Camera): void {
    if (!jewelCaseGroup.visible) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }

    jewelCaseGroup.updateMatrixWorld(true);
    lidForward.set(0, 0, 1).transformDirection(jewelCaseGroup.matrixWorld);
    jewelCaseGroup.getWorldPosition(caseWorldPos);
    camDir.copy(camera.position).sub(caseWorldPos).normalize();
    const lidInFront = lidForward.dot(camDir) > -0.1;

    const needCdRefract = !lidInFront || !mJacket.visible;
    caseMaterials.setUseCdRefract(needCdRefract);
    caseMaterials.setUseLidRefract(lidInFront);
    mLidPane.renderOrder = lidInFront ? 60 : 5;
    mLidRim.renderOrder = lidInFront ? 61 : 6;

    renderer.getClearColor(savedClearColor);
    const savedClearAlpha = renderer.getClearAlpha();

    // Pass 0 (Smart): CD ポリカーボネート背後の背景をキャプチャ（ジャケットで隠れていればスキップ）
    if (needCdRefract) {
      mCdPoly.visible = false;
      mCdEdge.visible = false;
      const prevSt0 = mHypeSticker.visible;
      const prevOb0 = obiGroup.visible;
      mHypeSticker.visible = false;
      obiGroup.visible = false;
      mLidPane.visible = !lidInFront;
      mLidRim.visible = !lidInFront;
      camera.layers.set(0);
      renderer.setRenderTarget(cdBgRT);
      renderer.setClearColor(0x00_00_00, 0);
      renderer.clear();
      renderer.render(scene, camera);
      mCdPoly.visible = true;
      mCdEdge.visible = true;
      mLidPane.visible = true;
      mLidRim.visible = true;
      mHypeSticker.visible = prevSt0;
      obiGroup.visible = prevOb0;
    }

    // Pass 1 & 2 (Smart): 前面蓋の屈折 + ハーフ解像度の厚み FBO（背面表示時はスキップ）
    if (lidInFront) {
      const prevSt1 = mHypeSticker.visible;
      const prevOb1 = obiGroup.visible;
      mHypeSticker.visible = false;
      obiGroup.visible = false;
      mLidPane.visible = false;
      mLidRim.visible = false;
      camera.layers.set(0);
      renderer.setRenderTarget(midRT);
      renderer.setClearColor(0x00_00_00, 0);
      renderer.clear();
      renderer.render(scene, camera);
      mLidPane.visible = true;
      mLidRim.visible = true;
      mHypeSticker.visible = prevSt1;
      obiGroup.visible = prevOb1;

      renderer.setRenderTarget(lidThicknessRT);
      renderer.setClearColor(0x00_00_00, 0);
      renderer.clear();
      camera.layers.set(1);
      scene.overrideMaterial = caseMaterials.lidThicknessMat;
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      camera.layers.set(0);
    }

    renderer.setRenderTarget(null);
    renderer.setClearColor(savedClearColor, savedClearAlpha);
    renderer.render(scene, camera);
  }

  function dispose(): void {
    cdBgRT.dispose();
    midRT.dispose();
    lidThicknessRT.dispose();
    caseMaterials.dispose();
    matrixTexture.texture.dispose();
    jacketTexture.texture.dispose();

    frontHitGeom.dispose();
    backHitGeom.dispose();
    frontSheetGeom.dispose();
    backSheetGeom.dispose();
    frontInnerGeom.dispose();
    backInnerGeom.dispose();
    sealGeom.dispose();

    // caseGeoms は getSharedPremiumCaseGeometries() でプロセス内共有しているため破棄しない
    for (const mat of [
      envFrontMat,
      envBackMat,
      envInnerMat,
      sealFrontMat,
      sealGlueMat,
      stickerMat,
      obiFrontMat,
      obiSpineMat,
      obiBackMat,
    ]) {
      disposeMaterial(mat);
    }
  }

  // 未開封（Stage 0）では前面とシールだけが画面に映るため、その 2 枚が揃えば即座に表示できる。
  // 開封済みで起動した場合は帯とジャケットも待つ。
  const whenReady = async () => {
    const required: Array<BlindCdCanvasTexture<TImage>> = [envFrontTexture, sealTexture];
    if (currentStage >= 2 || currentPart === "case") {
      required.push(obiFrontTexture, jacketTexture);
    }
    await Promise.all(required.map((canvasTexture) => canvasTexture.whenReady()));
  };

  return {
    root,
    envelopeGroup,
    sealGroup,
    jewelCaseGroup,
    setStage,
    setPart,
    setLabelStyle: applyLabelStyle,
    setIsLightStudio(isLight: boolean) {
      caseMaterials.setIsLightStudio(isLight);
    },
    setSmokedTray: applySmokedTray,
    setManualSealPeel,
    updateProps,
    update,
    getStage: () => currentStage,
    getPart: () => currentPart,
    setRefractionSize,
    warmupRefraction,
    renderWithRefraction,
    whenReady,
    dispose,
  };
}
