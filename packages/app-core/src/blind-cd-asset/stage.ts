import {
  BackSide,
  DirectionalLight,
  FrontSide,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Ray,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
} from "three";
import type { Object3D } from "three";
import type { BlindCdSurface } from "../blind-cd.ts";
import type { BlindCDAssetInstance } from "./asset.ts";
import type { BlindCdTextureFactory } from "./canvas.ts";
import { PREMIUM_CD_CASE_DIMS } from "./case-geometry.ts";
import {
  BLIND_CD_ENVELOPE_SIZE,
  createPillowyEnvelopeGeometry,
  hitsBlindCdSealAtRest,
  intersectBlindCdEnvelopeFront,
  updateSealGeometry,
} from "./geometry.ts";
import type { BlindCDProps } from "./props.ts";
import { BLIND_CD_TEXTURE_SIZES, drawEnvelopeFront, drawSealSticker } from "./textures.ts";

export const BLIND_CD_CAMERA_FOV = 36;
/** ACESFilmic のトーンマッピングに掛ける露出。 */
export const BLIND_CD_TONE_MAPPING_EXPOSURE = 1.18;
/** 一覧のスナップショットと、未開封のフォーカス表示で使うカメラの位置。 */
export const BLIND_CD_SNAPSHOT_CAMERA = { y: 0.06, z: 5.8 };
/** シールを剥がし切るまでに指を引く距離（px / pt）。 */
const BLIND_CD_PEEL_DRAG_DISTANCE = 140;
/** 指を離したときに開封とみなす剥がし量。 */
export const BLIND_CD_PEEL_COMMIT_THRESHOLD = 0.42;

const TAN_HALF_FOV = Math.tan(((BLIND_CD_CAMERA_FOV / 2) * Math.PI) / 180);

/** 柔らかなギャラリー調のスタジオ照明（温かな光で全体を均一に包む）をシーンに足す。 */
export function addBlindCdStudioLights(
  scene: Scene,
  {
    lamp = true,
  }: {
    /**
     * 正面の点光源（ランプ）を置くか。CD ケースを真正面に大きく置く場面では、
     * 透明なふたにランプが光の点としてはっきり映るので外す。
     */
    lamp?: boolean;
  } = {},
): void {
  scene.add(new HemisphereLight(0xff_fa_f2, 0x5c_4a_46, 1.55));
  const keyLight = new DirectionalLight(0xff_f6_e8, 1.45);
  keyLight.position.set(2.8, 4.8, 7.2);
  scene.add(keyLight);
  const fillLight = new DirectionalLight(0xf6_ef_e6, 0.95);
  fillLight.position.set(-4.5, 1.8, 5.5);
  scene.add(fillLight);
  const rimLight = new DirectionalLight(0xff_e4_c4, 0.7);
  rimLight.position.set(1.5, 3.2, -5.0);
  scene.add(rimLight);
  if (!lamp) {
    return;
  }
  const lampLight = new PointLight(0xff_f2_df, 1.0, 18, 1.5);
  lampLight.position.set(0, 1.6, 5.2);
  scene.add(lampLight);
}

export type BlindCdCameraPlacement = { fov: number; y: number; z: number };

/**
 * フォーカス時の縦長キャンバスでも、未開封時はリストのスナップショット（正方形・FOV 36°・z=5.8）と
 * 遠近感・端の膨らみまで同一の投影になるよう FOV とカメラ位置を計算する。
 * listSize は一覧でスナップショットを見せる正方形の一辺（width と同じ単位）。
 */
export function computeBlindCdCameraPlacement(
  width: number,
  height: number,
  unsealed: boolean,
): BlindCdCameraPlacement {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const aspect = Math.max(0.35, safeW / safeH);
  const listSize = Math.max(1, Math.min(safeW * 0.98, 460));
  const tanHalfFov = TAN_HALF_FOV * (safeH / listSize);
  const fov = (2 * Math.atan(tanHalfFov) * 180) / Math.PI;

  if (!unsealed) {
    return { fov, y: BLIND_CD_SNAPSHOT_CAMERA.y, z: BLIND_CD_SNAPSHOT_CAMERA.z };
  }
  // 開封後は CD カバー（上）と封筒の感想全体（下）が一回り大きく収まる距離にする
  const requiredHeight = 6.55;
  const requiredWidth = 3.72;
  const zForHeight = requiredHeight / (2 * tanHalfFov);
  const zForWidth = requiredWidth / (2 * tanHalfFov * aspect);
  return { fov, y: -0.14, z: Math.min(18, Math.max(zForHeight, zForWidth)) };
}

/** キャンバス内の位置を、左上 (0, 0)・右下 (1, 1) の割合で表したもの。 */
export type BlindCdPointerRatio = { x: number; y: number };

function raycasterAt(pointer: BlindCdPointerRatio, camera: PerspectiveCamera): Raycaster {
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(pointer.x * 2 - 1, -(pointer.y * 2 - 1)), camera);
  return raycaster;
}

function isVisibleInScene(object: Object3D): boolean {
  let cur: Object3D | null = object;
  while (cur) {
    if (!cur.visible) {
      return false;
    }
    cur = cur.parent;
  }
  return true;
}

/** 封筒の前面の UV で、中央に貼られた感想シート（滑らかなマット紙）の上か。 */
function isOnFeedbackSheet(u: number, v: number): boolean {
  return u >= 0.16 && u <= 0.84 && v >= 0.1 && v <= 0.74;
}

const scratchInverse = new Matrix4();
const scratchRay = new Ray();

/** 指の視線を、封筒の座標に直す。返す Ray は使い回すので、次に呼ぶまでに使い終える。 */
function envelopeRayAt<TImage>(
  pointer: BlindCdPointerRatio,
  camera: PerspectiveCamera,
  asset: BlindCDAssetInstance<TImage>,
): Ray {
  scratchInverse.copy(asset.envelopeGroup.matrixWorld).invert();
  return scratchRay.copy(raycasterAt(pointer, camera).ray).applyMatrix4(scratchInverse);
}

/**
 * 封をしている間の素材を、形を作る式から求める。見えるのは封筒の前面とシールだけなので、三角形を調べなくてよい。
 * 指の動きのたびに呼ばれ、モバイルの JS（Hermes）でも軽く済む。
 */
function sealedSurfaceAt<TImage>(
  pointer: BlindCdPointerRatio,
  asset: BlindCDAssetInstance<TImage>,
  camera: PerspectiveCamera,
): BlindCdSurface | null {
  if (!isVisibleInScene(asset.envelopeGroup)) {
    return null;
  }
  const { width: w, height: h } = BLIND_CD_ENVELOPE_SIZE;
  const ray = envelopeRayAt(pointer, camera, asset);
  if (isVisibleInScene(asset.sealGroup) && hitsBlindCdSealAtRest(ray, h)) {
    return "kraft";
  }
  const point = intersectBlindCdEnvelopeFront(ray, w, h);
  if (!point || point.u < 0 || point.u > 1 || point.v < 0 || point.v > 1) {
    return null;
  }
  // 上端の親指くぼみの奥は、背面のクラフト紙が見えている
  return isOnFeedbackSheet(point.u, point.v) ? "sheet" : "kraft";
}

const scratchCaseInverse = new Matrix4();
const scratchCaseRay = new Ray();

/**
 * 視線が CD ケースの前面矩形（幅 W × 高さ H）に当たるかを、メッシュの三角形を調べずに平面交差だけで判定する。
 * CD ケースは摩擦音を出さないため、指がケース上にあるときはここで即座に遮蔽判定して null を返す。
 */
function hitsBlindCdCaseBounds<TImage>(
  pointer: BlindCdPointerRatio,
  asset: BlindCDAssetInstance<TImage>,
  camera: PerspectiveCamera,
): boolean {
  if (!isVisibleInScene(asset.jewelCaseGroup)) {
    return false;
  }
  scratchCaseInverse.copy(asset.jewelCaseGroup.matrixWorld).invert();
  const ray = scratchCaseRay
    .copy(raycasterAt(pointer, camera).ray)
    .applyMatrix4(scratchCaseInverse);
  const dz = ray.direction.z;
  if (Math.abs(dz) < 1e-6) {
    return false;
  }
  const t = (PREMIUM_CD_CASE_DIMS.D / 2 - ray.origin.z) / dz;
  if (t < 0) {
    return false;
  }
  const x = ray.origin.x + ray.direction.x * t;
  const y = ray.origin.y + ray.direction.y * t;
  return Math.abs(x) <= PREMIUM_CD_CASE_DIMS.W / 2 && Math.abs(y) <= PREMIUM_CD_CASE_DIMS.H / 2;
}

/**
 * 指が触れている面の素材を判別する。
 * CD ケースは撫でても音を出さない（重い三角形レイキャストも避ける）ため、
 * 開封後にケース上へ触れた場合は null を返し、見えている封筒部分だけを式ベースで判別する。
 */
export function hitTestBlindCdSurface<TImage>(
  pointer: BlindCdPointerRatio,
  asset: BlindCDAssetInstance<TImage>,
  camera: PerspectiveCamera,
  unsealed: boolean,
): BlindCdSurface | null {
  if (!unsealed) {
    return sealedSurfaceAt(pointer, asset, camera);
  }
  if (hitsBlindCdCaseBounds(pointer, asset, camera)) {
    return null;
  }
  if (!isVisibleInScene(asset.envelopeGroup)) {
    return null;
  }
  const { width: w, height: h } = BLIND_CD_ENVELOPE_SIZE;
  const ray = envelopeRayAt(pointer, camera, asset);
  const point = intersectBlindCdEnvelopeFront(ray, w, h);
  if (!point || point.u < 0 || point.u > 1 || point.v < 0 || point.v > 1) {
    return null;
  }
  return isOnFeedbackSheet(point.u, point.v) ? "sheet" : "kraft";
}

/**
 * 封緘シールか、指で掴みやすいよう広げたシール周辺（封筒上端の中央）に触れているか。
 * 封をしている間だけ呼ばれるので、シールは剥がしていない形として式で調べる。
 */
export function hitTestBlindCdSealArea<TImage>(
  pointer: BlindCdPointerRatio,
  asset: BlindCDAssetInstance<TImage>,
  camera: PerspectiveCamera,
): boolean {
  const { width: w, height: h } = BLIND_CD_ENVELOPE_SIZE;
  const ray = envelopeRayAt(pointer, camera, asset);
  if (hitsBlindCdSealAtRest(ray, h)) {
    return true;
  }
  const point = intersectBlindCdEnvelopeFront(ray, w, h);
  if (!point || point.u < 0 || point.u > 1 || point.v < 0 || point.v > 1) {
    return false;
  }
  return Math.abs(point.x) <= 0.72 && point.y >= 0.85;
}

/**
 * シールを引く指の移動から、剥がし量（0〜1）と斜めに引く向き（-1〜1）を求める。
 * dx は右へ、dyUp は上へ動かした距離（px / pt）。下へ引いたときは剥がさない。
 */
export type BlindCdSealPeel = {
  /** 指を引いた距離（px / pt）。 */
  pullDistance: number;
  /** 剥がし量（0〜1）。 */
  progress: number;
  /** 斜めに引く向き（-1〜1）。 */
  bias: number;
};

export function computeBlindCdSealPeel(dx: number, dyUp: number): BlindCdSealPeel {
  const pullDistance = dyUp > 0 ? Math.hypot(dx * 0.72, dyUp) : 0;
  return {
    pullDistance,
    progress: Math.max(0, Math.min(1, pullDistance / BLIND_CD_PEEL_DRAG_DISTANCE)),
    bias: Math.max(-1, Math.min(1, dx / Math.max(52, Math.abs(dyUp) + 32))),
  };
}

/** 端末の傾き（度）。画面の向きに合わせた、画面の軸まわりの回転で表す。 */
export type BlindCdDeviceAngles = {
  /** 画面の横軸まわりの回転。画面の上端を手前へ起こすと増える。 */
  pitchDeg: number;
  /** 画面の縦軸まわりの回転。画面の右端を奥へ倒すと増える。 */
  rollDeg: number;
};

/** 指の位置と端末の傾きに向けて CD を傾けるバネの状態。pointer と device は -1〜1 の割合。 */
export type BlindCdTiltState = {
  pointerX: number;
  pointerY: number;
  velX: number;
  velY: number;
  targetPointerX: number;
  targetPointerY: number;
  touching: boolean;
  /** 端末から届いた最新の傾き。まだ届いていなければ null。 */
  deviceAngles: BlindCdDeviceAngles | null;
  /** 端末を構えている向きとみなす傾き。いまの傾きへゆっくり寄せる。 */
  deviceRest: BlindCdDeviceAngles | null;
};

export function createBlindCdTiltState(): BlindCdTiltState {
  return {
    pointerX: 0,
    pointerY: 0,
    velX: 0,
    velY: 0,
    targetPointerX: 0,
    targetPointerY: 0,
    touching: false,
    deviceAngles: null,
    deviceRest: null,
  };
}

/** 構えた向きからこの角度（度）だけ傾けると、指を端に置いたときと同じだけ CD が傾く。 */
const DEVICE_TILT_RANGE_DEG = 24;
/** 傾けたまま構え直したとき、その向きを正面とみなし直すまでの時定数（秒）。 */
const DEVICE_REST_TIME_CONSTANT_SEC = 2.5;
/** 1 回の読み取りでこれより大きく変わったら、オイラー角の折り返しとみなして構えた向きを取り直す。 */
const DEVICE_JUMP_DEG = 40;

/** 角度の差を -180〜180 度に収める。 */
function wrapDeg(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

/**
 * 端末の傾きの読み取りを渡す。読み取れなくなったら null を渡す。
 * 角度が急に飛んだとき（真上を向けたときのオイラー角の折り返しなど）は、その向きを構えた向きとして取り直す。
 */
export function setBlindCdDeviceAngles(
  tilt: BlindCdTiltState,
  angles: BlindCdDeviceAngles | null,
): void {
  const prev = tilt.deviceAngles;
  tilt.deviceAngles = angles;
  if (!angles) {
    tilt.deviceRest = null;
    return;
  }
  const jumped =
    prev !== null &&
    (Math.abs(wrapDeg(angles.pitchDeg - prev.pitchDeg)) > DEVICE_JUMP_DEG ||
      Math.abs(wrapDeg(angles.rollDeg - prev.rollDeg)) > DEVICE_JUMP_DEG);
  if (!tilt.deviceRest || jumped) {
    tilt.deviceRest = { ...angles };
  }
}

/** 端末の傾きから求めた、CD を傾ける目標。指の位置と同じく -1〜1 の割合。 */
type DeviceTiltOffset = { x: number; y: number };

/**
 * 構えた向きからの傾きを -1〜1 で返し、構えた向きをいまの傾きへ寄せる。
 * CD は手に持った物のように端末と同じ向きへ回す。奥へ倒すと上端が奥へ行って下側が見え、右へ倒すと左側が見える。
 * 指で押した側が奥へ沈む向きとも一致する。
 */
function stepDeviceTilt(tilt: BlindCdTiltState, dt: number): DeviceTiltOffset {
  const angles = tilt.deviceAngles;
  const rest = tilt.deviceRest;
  if (!angles || !rest) {
    return { x: 0, y: 0 };
  }
  const dPitch = wrapDeg(angles.pitchDeg - rest.pitchDeg);
  const dRoll = wrapDeg(angles.rollDeg - rest.rollDeg);
  const follow = 1 - Math.exp(-dt / DEVICE_REST_TIME_CONSTANT_SEC);
  rest.pitchDeg = wrapDeg(rest.pitchDeg + dPitch * follow);
  rest.rollDeg = wrapDeg(rest.rollDeg + dRoll * follow);
  return {
    x: clampUnit(dRoll / DEVICE_TILT_RANGE_DEG),
    y: clampUnit(dPitch / DEVICE_TILT_RANGE_DEG),
  };
}

/**
 * 1 フレーム分、傾きのバネを進めてアセット全体の向きに反映する。
 * 目標は指の位置と端末の傾きを足したもの。2 次のバネで追い、指を離して端末も動かさなければ正面で止まる。
 * 視差効果を減らす設定のときは、端末の傾きを使わない。
 */
export function stepBlindCdTilt(
  root: Group,
  tilt: BlindCdTiltState,
  dt: number,
  reducedMotion: boolean,
): void {
  const device = stepDeviceTilt(tilt, dt);
  const targetX = clampUnit(tilt.targetPointerX + (reducedMotion ? 0 : device.x));
  const targetY = clampUnit(tilt.targetPointerY + (reducedMotion ? 0 : device.y));
  const stiffness = tilt.touching ? 120 : 68;
  const damping = tilt.touching ? 18 : 13.5;
  const ax = (targetX - tilt.pointerX) * stiffness - tilt.velX * damping;
  const ay = (targetY - tilt.pointerY) * stiffness - tilt.velY * damping;
  tilt.velX += ax * dt;
  tilt.velY += ay * dt;
  tilt.pointerX += tilt.velX * dt;
  tilt.pointerY += tilt.velY * dt;

  root.rotation.y = tilt.pointerX * 0.34;
  root.rotation.x = tilt.pointerY * 0.24;
}

/**
 * 一覧のスナップショット用の、封をした封筒だけのシーン。投稿ごとに setProps で前面とシールを描き直して撮る。
 * 撮る大きさの正方形に合わせて、カメラは BLIND_CD_SNAPSHOT_CAMERA から正面を見る。
 */
export type BlindCdSnapshotScene<TImage> = {
  scene: Scene;
  camera: PerspectiveCamera;
  /** 投稿の内容で封筒の前面とシールを描き直し、テクスチャに入ると解決する。 */
  setProps: (props: BlindCDProps<TImage>) => Promise<void>;
};

export function createBlindCdSnapshotScene<TImage>({
  textures,
  envelopeBaseImage,
}: {
  textures: BlindCdTextureFactory<TImage>;
  envelopeBaseImage: TImage | null;
}): BlindCdSnapshotScene<TImage> {
  const scene = new Scene();
  const camera = new PerspectiveCamera(BLIND_CD_CAMERA_FOV, 1, 0.5, 60);
  camera.position.set(0, BLIND_CD_SNAPSHOT_CAMERA.y, BLIND_CD_SNAPSHOT_CAMERA.z);
  addBlindCdStudioLights(scene);

  const blank: BlindCDProps<TImage> = {
    catalogNo: "",
    duration: "",
    barcodeDigits: "",
    title: "",
    artist: "",
    reviewer: "",
    review: "",
  };
  const sizes = BLIND_CD_TEXTURE_SIZES;
  const frontTexture = textures.create(
    sizes.envelopeFront.width,
    sizes.envelopeFront.height,
    (ctx) => drawEnvelopeFront(ctx, envelopeBaseImage, blank),
  );
  const sealTexture = textures.create(sizes.sealSticker.width, sizes.sealSticker.height, (ctx) =>
    drawSealSticker(ctx, blank),
  );
  for (const { texture } of [frontTexture, sealTexture]) {
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
  }

  const root = new Group();
  const envFrontMat = new MeshStandardMaterial({
    map: frontTexture.texture,
    roughness: 0.96,
    metalness: 0,
    side: FrontSide,
  });
  const envInnerMat = new MeshStandardMaterial({
    color: 0x3f_24_25,
    roughness: 0.96,
    metalness: 0,
    side: BackSide,
  });
  const { width: envW, height: envH } = BLIND_CD_ENVELOPE_SIZE;
  const frontGeom = createPillowyEnvelopeGeometry(envW, envH, 1);
  const backGeom = createPillowyEnvelopeGeometry(envW, envH, -1);
  root.add(
    new Mesh(frontGeom, envFrontMat),
    new Mesh(frontGeom, envInnerMat),
    new Mesh(backGeom, envInnerMat),
  );

  const sealGeom = new PlaneGeometry(0.48, 1.0, 4, 36);
  updateSealGeometry(sealGeom, 0, envH);
  const sealFrontMat = new MeshStandardMaterial({
    map: sealTexture.texture,
    roughness: 0.78,
    metalness: 0.02,
    side: FrontSide,
  });
  const sealGlueMat = new MeshStandardMaterial({
    color: 0xe6_dc_c8,
    roughness: 0.55,
    metalness: 0.05,
    side: BackSide,
  });
  root.add(new Mesh(sealGeom, sealFrontMat), new Mesh(sealGeom, sealGlueMat));
  scene.add(root);

  const setProps = async (props: BlindCDProps<TImage>) => {
    frontTexture.redraw((ctx) => drawEnvelopeFront(ctx, envelopeBaseImage, props));
    sealTexture.redraw((ctx) => drawSealSticker(ctx, props));
    await Promise.all([frontTexture.whenReady(), sealTexture.whenReady()]);
  };

  return { scene, camera, setProps };
}
