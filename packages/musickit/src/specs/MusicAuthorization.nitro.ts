import type { HybridObject } from "react-native-nitro-modules";

/**
 * enum MusicAuthorization.Status
 * @availability iOS 15.0+
 */
export type MusicAuthorization_Status = "notDetermined" | "denied" | "restricted" | "authorized";

/**
 * The static members of struct MusicAuthorization.
 * @availability iOS 15.0+
 */
export interface MusicAuthorization_Static extends HybridObject<{ ios: "swift" }> {
  /** static var currentStatus: MusicAuthorization.Status { get } */
  readonly currentStatus: MusicAuthorization_Status;
  /** static func request() async -> MusicAuthorization.Status */
  request(): Promise<MusicAuthorization_Status>;
}
