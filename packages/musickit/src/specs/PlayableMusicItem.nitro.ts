import type { HybridObject } from "react-native-nitro-modules";
import type { PlayParameters } from "./PlayParameters.nitro.ts";

/**
 * protocol PlayableMusicItem: MusicItem. The item types conforming to it extend this spec, so
 * `any PlayableMusicItem` is this spec (docs/adr/0032).
 * @availability iOS 15.0+
 */
export interface PlayableMusicItem extends HybridObject<{ ios: "swift" }> {
  /** var id: MusicItemID { get } (MusicItem) */
  readonly id: string;
  /** var playParameters: PlayParameters? { get } */
  readonly playParameters?: PlayParameters;
}
