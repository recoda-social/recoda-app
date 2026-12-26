import type { HybridObject } from "react-native-nitro-modules";
import type { Genre } from "./Genre.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Playlist,
  MusicItemCollection_Song,
} from "./MusicItemCollection.nitro.ts";

/**
 * enum MusicCatalogChartKind. Swift's `@unknown default` is undefined where a kind is read.
 * @availability iOS 16.0+
 */
export type MusicCatalogChartKind = "mostPlayed" | "cityTop" | "dailyGlobalTop";

/** A type conforming to MusicCatalogChartRequestable, passed as the type itself (`Song.self`). */
export type MusicCatalogChartRequestable_Type = "Album" | "MusicVideo" | "Playlist" | "Song";

/**
 * struct MusicCatalogChart<Album>
 * @availability iOS 16.0+
 */
export interface MusicCatalogChart_Album extends HybridObject<{ ios: "swift" }> {
  /** let id: String */
  readonly id: string;
  /** let kind: MusicCatalogChartKind (undefined for a kind added after this module) */
  readonly kind?: MusicCatalogChartKind;
  /** let title: String */
  readonly title: string;
  /** let items: MusicItemCollection<Album> */
  readonly items: MusicItemCollection_Album;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogChart<MusicVideo>
 * @availability iOS 16.0+
 */
export interface MusicCatalogChart_MusicVideo extends HybridObject<{ ios: "swift" }> {
  /** let id: String */
  readonly id: string;
  /** let kind: MusicCatalogChartKind (undefined for a kind added after this module) */
  readonly kind?: MusicCatalogChartKind;
  /** let title: String */
  readonly title: string;
  /** let items: MusicItemCollection<MusicVideo> */
  readonly items: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogChart<Playlist>
 * @availability iOS 16.0+
 */
export interface MusicCatalogChart_Playlist extends HybridObject<{ ios: "swift" }> {
  /** let id: String */
  readonly id: string;
  /** let kind: MusicCatalogChartKind (undefined for a kind added after this module) */
  readonly kind?: MusicCatalogChartKind;
  /** let title: String */
  readonly title: string;
  /** let items: MusicItemCollection<Playlist> */
  readonly items: MusicItemCollection_Playlist;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogChart<Song>
 * @availability iOS 16.0+
 */
export interface MusicCatalogChart_Song extends HybridObject<{ ios: "swift" }> {
  /** let id: String */
  readonly id: string;
  /** let kind: MusicCatalogChartKind (undefined for a kind added after this module) */
  readonly kind?: MusicCatalogChartKind;
  /** let title: String */
  readonly title: string;
  /** let items: MusicItemCollection<Song> */
  readonly items: MusicItemCollection_Song;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogChartsResponse
 * @availability iOS 16.0+
 */
export interface MusicCatalogChartsResponse extends HybridObject<{ ios: "swift" }> {
  /** let albumCharts: [MusicCatalogChart<Album>] */
  readonly albumCharts: Array<MusicCatalogChart_Album>;
  /** let musicVideoCharts: [MusicCatalogChart<MusicVideo>] */
  readonly musicVideoCharts: Array<MusicCatalogChart_MusicVideo>;
  /** let playlistCharts: [MusicCatalogChart<Playlist>] */
  readonly playlistCharts: Array<MusicCatalogChart_Playlist>;
  /** let songCharts: [MusicCatalogChart<Song>] */
  readonly songCharts: Array<MusicCatalogChart_Song>;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogChartsRequest
 * @availability iOS 16.0+
 */
export interface MusicCatalogChartsRequest extends HybridObject<{ ios: "swift" }> {
  /** var genre: Genre? { get } */
  readonly genre?: Genre;
  /** var kinds: [MusicCatalogChartKind] { get } */
  readonly kinds: Array<MusicCatalogChartKind>;
  /** var types: [any MusicCatalogChartRequestable.Type] { get } */
  readonly types: Array<MusicCatalogChartRequestable_Type>;
  /** var limit: Int? */
  limit?: number;
  /** var offset: Int? */
  offset?: number;
  /** func response() async throws -> MusicCatalogChartsResponse */
  response(): Promise<MusicCatalogChartsResponse>;
}

/** The initializer of struct MusicCatalogChartsRequest. */
export interface MusicCatalogChartsRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init(genre: Genre? = nil, kinds: [MusicCatalogChartKind] = [.mostPlayed], types: [any MusicCatalogChartRequestable.Type]) */
  init_(
    genre: Genre | undefined,
    kinds: Array<MusicCatalogChartKind>,
    types: Array<MusicCatalogChartRequestable_Type>,
  ): MusicCatalogChartsRequest;
}
