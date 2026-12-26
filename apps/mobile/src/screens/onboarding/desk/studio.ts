import {
  DirectionalLight,
  EquirectangularReflectionMapping,
  HemisphereLight,
  Mesh,
  PlaneGeometry,
  SRGBColorSpace,
  ShadowNodeMaterial,
} from "three/webgpu";
import { positionWorld, vec3 } from "three/tsl";
import type { DataTexture, Scene } from "three/webgpu";
import { rawColor } from "./color.ts";
import { pixelTexture } from "./pixel-texture.ts";
import type { DecodedImage } from "./pixel-texture.ts";
import { castSoftShadow } from "./soft-shadow.ts";

type Vec3 = readonly [number, number, number];

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

/** 見本の CD（updateLightAngle(38)）と同じ角度。キーライトは右上の手前から当てる。 */
const KEY_ANGLE = (38 * Math.PI) / 180;
const KEY_POSITION: Vec3 = [Math.cos(KEY_ANGLE) * 3.2, Math.sin(KEY_ANGLE) * 3.2, 5.2];

/**
 * 元の CD シェーダーの方向ベクトル（キーライトが約 55.3°）を、Z 軸まわりに回して
 * オンボーディングのキーライト方位（KEY_ANGLE = 38°）へ揃える。
 */
const CD_REF_KEY_ANGLE = Math.atan2(0.65, 0.45);
const CD_LIGHT_ROTATION = KEY_ANGLE - CD_REF_KEY_ANGLE;

function rotateCdLight([x, y, z]: Vec3): Vec3 {
  const c = Math.cos(CD_LIGHT_ROTATION);
  const s = Math.sin(CD_LIGHT_ROTATION);
  return [x * c - y * s, x * s + y * c, z];
}

function alignCdLight(vec: Vec3): Vec3 {
  return normalize(rotateCdLight(vec));
}

type DeskLight = {
  /** 机の色（見本の scene.background）。3D が出る前と、3D を出せない端末でも見せる。 */
  background: string;
  backgroundHex: number;
  /** キーライトの位置と、その向き（単位ベクトル）。 */
  key: Vec3;
  keyDirection: Vec3;
  /** CD のポリカシェーダーが使う方向ベクトル（オンボーディングの KEY_ANGLE に揃えた単位ベクトル）。 */
  cdPrimary: Vec3;
  cdSecondary: Vec3;
  cdSoftbox: Vec3;
  /** CD の金属層シェーダーが使う有限距離のスタジオライト位置（ディスク半径で正規化した相対座標、KEY_ANGLE に回転済み）。 */
  cdLightPos1: Vec3;
  cdLightPos2: Vec3;
  cdLightPos3: Vec3;
};

/**
 * 机のスタジオの光。見本の CD（recoda_cd_iso_iec_60908.html）の照明を、6 つの物すべてに使う。
 * ワールド座標は、机の面が XY 平面（画面の右が +X、上が +Y）、カメラのある手前が +Z。
 * 光・環境・カメラはどれも固定し、物を動かしたときだけ映り込みと影が変わる。
 */
export const DESK_LIGHT: DeskLight = {
  background: "#eae8e1",
  backgroundHex: 0xea_e8_e1,
  key: KEY_POSITION,
  keyDirection: normalize(KEY_POSITION),
  cdPrimary: alignCdLight([0.45, 0.65, 0.68]),
  cdSecondary: alignCdLight([-0.65, 0.25, 0.7]),
  cdSoftbox: alignCdLight([0.24, 0.72, 0.65]),
  cdLightPos1: rotateCdLight([1.18, 1.55, 2.05]),
  cdLightPos2: rotateCdLight([-1.48, 0.52, 1.95]),
  cdLightPos3: rotateCdLight([0.42, -1.35, 2.2]),
};

/** 机に落ちる影の濃さ（見本の ShadowMaterial の opacity）。CD の上に落ちる影も同じ濃さにする。 */
export const DESK_SHADOW_OPACITY = 0.2;

/** 見本の CD の toneMappingExposure。 */
export const DESK_TONE_MAPPING_EXPOSURE = 1.0;

/**
 * r128 は光の強さに π を掛けて使う（PHYSICALLY_CORRECT_LIGHTS を使わない既定の動き）。
 * r155 からはその掛け算が無くなったので、見本の値に π を掛けて同じ明るさにする。
 */
const LEGACY_LIGHT_SCALE = Math.PI;

/** 影の地図の画素の数（幅、高さ）。 */
const SHADOW_MAP_SIZE: readonly [number, number] = [1024, 2048];
/** 影を調べる点を、面の向きに沿って浮かせる長さ（場面の単位。約 2 mm）。 */
const NORMAL_BIAS = 0.015;
/** 机の面で、影を調べる点を光から遠ざける長さ（場面の単位）。薄い CD やメモと机の深さの差を、影のゆとりより大きくする。 */
const FLOOR_OFFSET = 0.015;

export type ShadowBounds = { halfWidth: number; halfHeight: number };

/**
 * スタジオの環境マップ（正距円筒）の画素から、映り込みに使うテクスチャを作る。
 * 画素は JS スレッドの Skia で描く（studio-environment.ts）。行は Web の CanvasTexture（flipY）と同じ向きに並べてある。
 */
function environmentTexture(image: DecodedImage): DataTexture {
  const texture = pixelTexture(image, SRGBColorSpace);
  texture.mapping = EquirectangularReflectionMapping;
  return texture;
}

/**
 * 光と環境と、影だけを受ける机の面をシーンに置く。どれも一度置いたら動かさない。
 * 影の範囲は、画面に見える机の広さに合わせる。
 * このファイルは机の worklet のスレッドでも読み込むので、Skia を使わない。環境マップは描き終えた画素で受け取る。
 */
export function addDeskStudio(
  scene: Scene,
  bounds: ShadowBounds,
  environment: DecodedImage,
  /** 影を落とす物を、この層の物だけにする（影だけの形を別に置くとき）。なければ、画面に描く物がそのまま影を落とす。 */
  shadowLayer?: number,
): void {
  scene.environment = environmentTexture(environment);

  scene.add(
    new HemisphereLight(rawColor(0xff_ff_ff), rawColor(0xd8_d4_ca), 0.65 * LEGACY_LIGHT_SCALE),
  );

  const key = new DirectionalLight(rawColor(0xff_fd_f8), 0.95 * LEGACY_LIGHT_SCALE);
  key.position.set(...DESK_LIGHT.key);
  key.castShadow = true;
  if (shadowLayer !== undefined) {
    key.shadow.camera.layers.set(shadowLayer);
  }
  key.shadow.bias = -0.0004;
  // 面の向きに沿って影を調べる点を浮かせ、自分の影で縞に暗くなる（シャドウアクネ）のを防ぐ。
  // 持ち上げた物や重なって傾いた物は、光に対して面が寝るので、深さの差だけの bias では足りない
  key.shadow.normalBias = NORMAL_BIAS;
  const margin = 0.6;
  const { camera } = key.shadow;
  camera.right = bounds.halfWidth + margin;
  camera.left = -camera.right;
  camera.top = bounds.halfHeight + margin;
  camera.bottom = -camera.top;
  camera.near = 0.5;
  camera.far = 14;
  camera.updateProjectionMatrix();
  // 机は縦に長いので、影の地図も縦に長くする（1 画素の長さを縦と横で揃える）
  const [mapWidth, mapHeight] = SHADOW_MAP_SIZE;
  key.shadow.mapSize.set(mapWidth, mapHeight);
  key.updateMatrixWorld();
  castSoftShadow(key);
  scene.add(key);

  // 見本の床（ShadowMaterial、不透明度 0.20）。影だけを机の色の上に落とす
  const material = new ShadowNodeMaterial({ opacity: DESK_SHADOW_OPACITY });
  // 机は平らで、自分の影が落ちないので、浮かせる分を戻す。浮かせたままだと、机に置いた CD やメモ（厚さ約 2 mm）の影が消える
  const [lightX, lightY, lightZ] = DESK_LIGHT.keyDirection;
  material.receivedShadowPositionNode = positionWorld
    .sub(vec3(0, 0, NORMAL_BIAS))
    .sub(vec3(lightX, lightY, lightZ).mul(FLOOR_OFFSET));
  const floor = new Mesh(
    new PlaneGeometry((bounds.halfWidth + 2) * 2, (bounds.halfHeight + 2) * 2),
    material,
  );
  floor.receiveShadow = true;
  scene.add(floor);
}
