import type { HybridObject } from "react-native-nitro-modules";
import type { MusicItemCollection_Playlist } from "./MusicItemCollection.nitro.ts";
import type { Artwork, EditorialNotes, MusicPropertySource } from "./MusicItem.nitro.ts";

/**
 * class PartialMusicAsyncProperty<RadioShow>. RadioShow has one such property, and Nitro cannot carry a
 * string union with one literal, so the property is a native object (docs/adr/0032).
 */
export interface PartialMusicAsyncProperty_RadioShow extends HybridObject<{ ios: "swift" }> {
  /** var description: String { get } (of the MusicRelationshipProperty it is) */
  readonly description: string;
}

/** The properties of PartialMusicProperty where Root == RadioShow that `with(_:)` loads. */
export interface PartialMusicAsyncProperty_RadioShow_Static extends HybridObject<{ ios: "swift" }> {
  /** static let playlists: PartialMusicAsyncProperty<RadioShow> */
  readonly playlists: PartialMusicAsyncProperty_RadioShow;
}

/**
 * struct RadioShow
 * @availability iOS 15.4+
 */
export interface RadioShow extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var hostName: String? { get } */
  readonly hostName?: string;
  /** var name: String { get } */
  readonly name_: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var playlists: MusicItemCollection<Playlist>? { get } */
  readonly playlists?: MusicItemCollection_Playlist;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<RadioShow>]) async throws -> RadioShow */
  with(properties: Array<PartialMusicAsyncProperty_RadioShow>): Promise<RadioShow>;
  /** func with(_ properties: [PartialMusicAsyncProperty<RadioShow>], preferredSource: MusicPropertySource) async throws -> RadioShow */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_RadioShow>,
    preferredSource: MusicPropertySource,
  ): Promise<RadioShow>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct RadioShow. */
export interface RadioShow_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): RadioShow;
}
