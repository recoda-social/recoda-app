export { createBlindCDAsset } from "./blind-cd-asset/asset.ts";
export type {
  BlindCDAssetInstance,
  BlindCdAssetOptions,
  BlindCdUnsealLayout,
} from "./blind-cd-asset/asset.ts";
export type {
  BlindCdCanvas2D,
  BlindCdCanvasGradient,
  BlindCdCanvasTexture,
  BlindCdDraw,
  BlindCdTextureFactory,
} from "./blind-cd-asset/canvas.ts";
export { metadataToBlindCDProps } from "./blind-cd-asset/props.ts";
export type { BlindCDLabelStyle, BlindCDProps, BlindCDTrackItem } from "./blind-cd-asset/props.ts";
export type {
  BlindCdCaseMaterialsFactory,
  BlindCdCaseMaterialsInput,
  BlindCdCaseMaterialSet,
  BlindCdRenderHost,
} from "./blind-cd-asset/shaders.ts";
export {
  BLIND_CD_CAMERA_FOV,
  BLIND_CD_PEEL_COMMIT_THRESHOLD,
  BLIND_CD_SNAPSHOT_CAMERA,
  BLIND_CD_TONE_MAPPING_EXPOSURE,
  addBlindCdStudioLights,
  computeBlindCdCameraPlacement,
  computeBlindCdSealPeel,
  createBlindCdSnapshotScene,
  createBlindCdTiltState,
  hitTestBlindCdSealArea,
  hitTestBlindCdSurface,
  setBlindCdDeviceAngles,
  stepBlindCdTilt,
} from "./blind-cd-asset/stage.ts";
export type {
  BlindCdCameraPlacement,
  BlindCdDeviceAngles,
  BlindCdPointerRatio,
  BlindCdSealPeel,
  BlindCdSnapshotScene,
  BlindCdTiltState,
} from "./blind-cd-asset/stage.ts";
