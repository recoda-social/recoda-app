import type { HybridObject } from "react-native-nitro-modules";
import type { MusicItemCollection_Playlist } from "./MusicItemCollection.nitro.ts";
import type { Artwork, EditorialNotes, MusicPropertySource } from "./MusicItem.nitro.ts";

/**
 * enum Curator.Kind
 * @availability iOS 15.4+
 */
export type Curator_Kind = "editorial" | "external";

/**
 * class PartialMusicAsyncProperty<Curator>. Curator has one such property, and Nitro cannot carry a
 * string union with one literal, so the property is a native object (docs/adr/0032).
 */
export interface PartialMusicAsyncProperty_Curator extends HybridObject<{ ios: "swift" }> {
  /** var description: String { get } (of the MusicRelationshipProperty it is) */
  readonly description: string;
}

/** The properties of PartialMusicProperty where Root == Curator that `with(_:)` loads. */
export interface PartialMusicAsyncProperty_Curator_Static extends HybridObject<{ ios: "swift" }> {
  /** static let playlists: PartialMusicAsyncProperty<Curator> */
  readonly playlists: PartialMusicAsyncProperty_Curator;
}

/**
 * struct Curator
 * @availability iOS 15.4+
 */
export interface Curator extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var kind: Curator.Kind { get } (undefined for a case added in a later SDK) */
  readonly kind?: Curator_Kind;
  /** var name: String { get } */
  readonly name_: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var playlists: MusicItemCollection<Playlist>? { get } */
  readonly playlists?: MusicItemCollection_Playlist;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<Curator>]) async throws -> Curator */
  with(properties: Array<PartialMusicAsyncProperty_Curator>): Promise<Curator>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Curator>], preferredSource: MusicPropertySource) async throws -> Curator */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_Curator>,
    preferredSource: MusicPropertySource,
  ): Promise<Curator>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Curator. */
export interface Curator_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Curator;
}
