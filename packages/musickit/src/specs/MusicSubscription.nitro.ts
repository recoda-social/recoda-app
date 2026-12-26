import type { HybridObject } from "react-native-nitro-modules";

/**
 * struct MusicSubscription
 * @availability iOS 15.0+
 */
export interface MusicSubscription extends HybridObject<{ ios: "swift" }> {
  /** let canPlayCatalogContent: Bool */
  readonly canPlayCatalogContent: boolean;
  /** let canBecomeSubscriber: Bool */
  readonly canBecomeSubscriber: boolean;
  /** let hasCloudLibraryEnabled: Bool */
  readonly hasCloudLibraryEnabled: boolean;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicSubscription.Updates.Iterator
 * @availability iOS 15.0+
 */
export interface MusicSubscription_Updates_Iterator extends HybridObject<{ ios: "swift" }> {
  /** mutating func next() async -> MusicSubscription? */
  next(): Promise<MusicSubscription | undefined>;
}

/**
 * struct MusicSubscription.Updates: AsyncSequence
 * @availability iOS 15.0+
 */
export interface MusicSubscription_Updates extends HybridObject<{ ios: "swift" }> {
  /** func makeAsyncIterator() -> MusicSubscription.Updates.Iterator */
  makeAsyncIterator(): MusicSubscription_Updates_Iterator;
}

/**
 * The static members of struct MusicSubscription.
 * @availability iOS 15.0+
 */
export interface MusicSubscription_Static extends HybridObject<{ ios: "swift" }> {
  /** static var current: MusicSubscription { get async throws } */
  readonly current: Promise<MusicSubscription>;
  /** static var subscriptionUpdates: MusicSubscription.Updates { get } */
  readonly subscriptionUpdates: MusicSubscription_Updates;
}
