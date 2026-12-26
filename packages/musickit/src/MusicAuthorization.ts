import { MusicKitUnavailableError } from "./errors.ts";
import { staticMembers } from "./native.ts";
import type {
  MusicAuthorization_Static,
  MusicAuthorization_Status,
} from "./specs/MusicAuthorization.nitro.ts";

export type { MusicAuthorization_Status } from "./specs/MusicAuthorization.nitro.ts";

const statics = staticMembers<MusicAuthorization_Static>("MusicAuthorization_Static");

/**
 * struct MusicAuthorization
 * @availability iOS 15.0+
 */
export class MusicAuthorization {
  readonly $type = "MusicAuthorization";

  private constructor() {}

  /** static var currentStatus: MusicAuthorization.Status { get } */
  static get currentStatus(): MusicAuthorization_Status | MusicKitUnavailableError {
    const members = statics();
    return members instanceof MusicKitUnavailableError ? members : members.currentStatus;
  }

  /** static func request() async -> MusicAuthorization.Status */
  static async request(): Promise<MusicAuthorization_Status | MusicKitUnavailableError> {
    const members = statics();
    return members instanceof MusicKitUnavailableError ? members : members.request();
  }
}
