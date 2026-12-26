import type { HybridObject } from "react-native-nitro-modules";
import type { Album } from "./Album.nitro.ts";
import type { Artwork } from "./MusicItem.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_MusicPersonalRecommendation,
  MusicItemCollection_MusicPersonalRecommendation_Item,
  MusicItemCollection_Playlist,
  MusicItemCollection_Station,
} from "./MusicItemCollection.nitro.ts";
import type { Playlist } from "./Playlist.nitro.ts";
import type { Station } from "./Station.nitro.ts";

/** A type conforming to MusicPersonalRecommendationItem, passed as the type itself (`Album.self`). */
export type MusicPersonalRecommendationItem_Type = "Album" | "Playlist" | "Station";

/**
 * struct MusicPersonalRecommendation
 * @availability iOS 16.0+
 */
export interface MusicPersonalRecommendation extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** let title: String? */
  readonly title?: string;
  /** let reason: String? */
  readonly reason?: string;
  /** let nextRefreshDate: Date? */
  readonly nextRefreshDate?: Date;
  /** var types: [any MusicPersonalRecommendationItem.Type] { get } */
  readonly types: Array<MusicPersonalRecommendationItem_Type>;
  /** var albums: MusicItemCollection<Album> { get } */
  readonly albums: MusicItemCollection_Album;
  /** var playlists: MusicItemCollection<Playlist> { get } */
  readonly playlists: MusicItemCollection_Playlist;
  /** var stations: MusicItemCollection<Station> { get } */
  readonly stations: MusicItemCollection_Station;
  /** var items: MusicItemCollection<MusicPersonalRecommendation.Item> { get } */
  readonly items: MusicItemCollection_MusicPersonalRecommendation_Item;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct MusicPersonalRecommendation. */
export interface MusicPersonalRecommendation_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): MusicPersonalRecommendation;
}

/** enum MusicPersonalRecommendation.Item: its case names, and "unknown" for Swift's `@unknown default`. */
export type MusicPersonalRecommendation_Item_Case = "album" | "playlist" | "station" | "unknown";

/**
 * enum MusicPersonalRecommendation.Item. The associated value is read through the property named after the case.
 * @availability iOS 16.0+
 */
export interface MusicPersonalRecommendation_Item extends HybridObject<{ ios: "swift" }> {
  /** var id: MusicItemID { get } */
  readonly id: string;
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: MusicPersonalRecommendation_Item_Case;
  /** case album(Album) */
  readonly album?: Album;
  /** case playlist(Playlist) */
  readonly playlist?: Playlist;
  /** case station(Station) */
  readonly station?: Station;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var title: String { get } */
  readonly title: string;
  /** var subtitle: String? { get } */
  readonly subtitle?: string;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of enum MusicPersonalRecommendation.Item. */
export interface MusicPersonalRecommendation_Item_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): MusicPersonalRecommendation_Item;
}

/**
 * struct MusicPersonalRecommendationsResponse
 * @availability iOS 16.0+
 */
export interface MusicPersonalRecommendationsResponse extends HybridObject<{ ios: "swift" }> {
  /** let recommendations: MusicItemCollection<MusicPersonalRecommendation> */
  readonly recommendations: MusicItemCollection_MusicPersonalRecommendation;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicPersonalRecommendationsRequest
 * @availability iOS 16.0+
 */
export interface MusicPersonalRecommendationsRequest extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var offset: Int? */
  offset?: number;
  /** func response() async throws -> MusicPersonalRecommendationsResponse */
  response(): Promise<MusicPersonalRecommendationsResponse>;
}

/** The initializers of struct MusicPersonalRecommendationsRequest. */
export interface MusicPersonalRecommendationsRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init() (named init_ because init is a Swift keyword) */
  init_(): MusicPersonalRecommendationsRequest;
  /** init<S>(refreshing recommendations: S) where S.Element == MusicPersonalRecommendation */
  initRefreshing(
    recommendations: Array<MusicPersonalRecommendation>,
  ): MusicPersonalRecommendationsRequest;
}
