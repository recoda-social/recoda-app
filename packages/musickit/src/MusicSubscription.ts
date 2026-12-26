import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { NATIVE, staticMembers } from "./native.ts";
import { asyncSequence } from "./sequence.ts";
import type {
  MusicSubscription as MusicSubscriptionSpec,
  MusicSubscription_Static,
} from "./specs/MusicSubscription.nitro.ts";

/**
 * enum MusicSubscription.Error: the `code` of a MusicKitError whose `domain` is "MusicSubscription.Error".
 * @availability iOS 15.0+
 */
export type MusicSubscription_Error =
  | "unknown"
  | "permissionDenied"
  | "privacyAcknowledgementRequired";

const statics = staticMembers<MusicSubscription_Static>("MusicSubscription_Static");

/**
 * struct MusicSubscription
 * @availability iOS 15.0+
 */
export class MusicSubscription {
  readonly $type = "MusicSubscription";
  readonly [NATIVE]: MusicSubscriptionSpec;

  /** Wraps a native MusicSubscription. Read `MusicSubscription.current` instead of calling this. */
  constructor(native: MusicSubscriptionSpec) {
    this[NATIVE] = native;
  }

  /** let canPlayCatalogContent: Bool */
  get canPlayCatalogContent(): boolean {
    return this[NATIVE].canPlayCatalogContent;
  }

  /** let canBecomeSubscriber: Bool */
  get canBecomeSubscriber(): boolean {
    return this[NATIVE].canBecomeSubscriber;
  }

  /** let hasCloudLibraryEnabled: Bool */
  get hasCloudLibraryEnabled(): boolean {
    return this[NATIVE].hasCloudLibraryEnabled;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** static var current: MusicSubscription { get async throws } */
  static get current(): Promise<MusicSubscription | MusicKitError | MusicKitUnavailableError> {
    const members = statics();
    if (members instanceof MusicKitUnavailableError) {
      return Promise.resolve(members);
    }
    return members.current.then((native) => new MusicSubscription(native), toMusicKitError);
  }

  /** static var subscriptionUpdates: MusicSubscription.Updates { get } */
  static get subscriptionUpdates(): AsyncIterable<MusicSubscription> | MusicKitUnavailableError {
    const members = statics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const updates = members.subscriptionUpdates;
    return asyncSequence(() => {
      const iterator = updates.makeAsyncIterator();
      return {
        next: async () => {
          const native = await iterator.next();
          return native && new MusicSubscription(native);
        },
      };
    });
  }
}
