// @ts-check
/**
 * Expo config plugin for musickit. It writes, at prebuild, what MusicKit needs in Info.plist, so
 * the generated ios/ directory always has it:
 * - NSAppleMusicUsageDescription: iOS ends the app when it asks for Apple Music access
 *   (MusicAuthorization.request()) without it.
 * - UIBackgroundModes "audio" (with backgroundPlayback: true): ApplicationMusicPlayer keeps playing
 *   when the app goes to the background or the screen locks.
 *
 * app.config.ts: plugins: [["musickit", { appleMusicUsageDescription: "…", backgroundPlayback: true }]]
 */

const DEFAULT_USAGE_DESCRIPTION = "Allow $(PRODUCT_NAME) to access Apple Music.";

/**
 * @typedef {{ appleMusicUsageDescription?: string; backgroundPlayback?: boolean }} MusicKitPluginProps
 * @typedef {{ ios?: { infoPlist?: Record<string, unknown> } }} ExpoConfig
 */

/**
 * UIBackgroundModes with "audio" added once, keeping the modes other plugins wrote.
 * @param {unknown} modes
 * @returns {Array<unknown>}
 */
function withAudioMode(modes) {
  const list = Array.isArray(modes) ? modes : [];
  return list.includes("audio") ? list : [...list, "audio"];
}

/**
 * @template {ExpoConfig} Config
 * @param {Config} config
 * @param {MusicKitPluginProps} [props]
 * @returns {Config}
 */
export default function withMusicKit(config, props = {}) {
  /** @type {Record<string, unknown>} */
  const infoPlist = {
    ...config.ios?.infoPlist,
    NSAppleMusicUsageDescription:
      props.appleMusicUsageDescription ??
      config.ios?.infoPlist?.NSAppleMusicUsageDescription ??
      DEFAULT_USAGE_DESCRIPTION,
  };
  if (props.backgroundPlayback) {
    infoPlist.UIBackgroundModes = withAudioMode(infoPlist.UIBackgroundModes);
  }
  return { ...config, ios: { ...config.ios, infoPlist } };
}
