import type { HybridObject } from "react-native-nitro-modules";
import type { MusicItemCollection_Album } from "./MusicItemCollection.nitro.ts";
import type { Artwork, MusicPropertySource } from "./MusicItem.nitro.ts";

/** The properties of PartialMusicProperty where Root == RecordLabel that `with(_:)` loads. */
export type PartialMusicAsyncProperty_RecordLabel = "latestReleases" | "topReleases";

/**
 * struct RecordLabel
 * @availability iOS 15.0+
 */
export interface RecordLabel extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var shortDescription: String? { get } */
  readonly shortDescription?: string;
  /** var standardDescription: String? { get } */
  readonly standardDescription?: string;
  /** var name: String { get } */
  readonly name_: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var latestReleases: MusicItemCollection<Album>? { get } */
  readonly latestReleases?: MusicItemCollection_Album;
  /** var topReleases: MusicItemCollection<Album>? { get } */
  readonly topReleases?: MusicItemCollection_Album;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<RecordLabel>]) async throws -> RecordLabel */
  with(properties: Array<PartialMusicAsyncProperty_RecordLabel>): Promise<RecordLabel>;
  /** func with(_ properties: [PartialMusicAsyncProperty<RecordLabel>], preferredSource: MusicPropertySource) async throws -> RecordLabel */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_RecordLabel>,
    preferredSource: MusicPropertySource,
  ): Promise<RecordLabel>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct RecordLabel. */
export interface RecordLabel_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): RecordLabel;
}
