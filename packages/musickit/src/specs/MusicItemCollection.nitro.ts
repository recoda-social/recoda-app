import type { HybridObject } from "react-native-nitro-modules";
import type { RecentlyPlayedMusicItem } from "./RecentlyPlayedMusicItem.nitro.ts";
import type {
  MusicPersonalRecommendation,
  MusicPersonalRecommendation_Item,
} from "./MusicPersonalRecommendation.nitro.ts";
import type { MusicLibrarySearchResponse_TopResult } from "./MusicLibrary.nitro.ts";
import type { RadioShow } from "./RadioShow.nitro.ts";
import type { Curator } from "./Curator.nitro.ts";
import type { RecordLabel } from "./RecordLabel.nitro.ts";
import type { Track } from "./Track.nitro.ts";
import type { MusicVideo } from "./MusicVideo.nitro.ts";
import type { Station } from "./Station.nitro.ts";
import type { Genre } from "./Genre.nitro.ts";
import type { Album } from "./Album.nitro.ts";
import type { Artist } from "./Artist.nitro.ts";
import type { MusicCatalogSearchResponse_TopResult } from "./MusicCatalog.nitro.ts";
import type { Playlist, Playlist_Entry } from "./Playlist.nitro.ts";
import type { Song } from "./Song.nitro.ts";

/**
 * struct MusicItemCollection<Song>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Song extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Song>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Song | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Song>;
}

/**
 * struct MusicItemCollection<Album>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Album extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Album>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Album | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Album>;
}

/**
 * struct MusicItemCollection<Artist>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Artist extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Artist>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Artist | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Artist>;
}

/**
 * struct MusicItemCollection<Playlist>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Playlist extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Playlist>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Playlist | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Playlist>;
}

/**
 * struct MusicItemCollection<MusicCatalogSearchResponse.TopResult>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_MusicCatalogSearchResponse_TopResult extends HybridObject<{
  ios: "swift";
}> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicCatalogSearchResponse.TopResult>? */
  nextBatch(
    limit?: number,
  ): Promise<MusicItemCollection_MusicCatalogSearchResponse_TopResult | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<MusicCatalogSearchResponse_TopResult>;
}

/**
 * struct MusicItemCollection<Genre>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Genre extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Genre>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Genre | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Genre>;
}

/**
 * struct MusicItemCollection<Station>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Station extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Station>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Station | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Station>;
}

/**
 * struct MusicItemCollection<MusicVideo>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_MusicVideo extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicVideo>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_MusicVideo | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<MusicVideo>;
}

/**
 * struct MusicItemCollection<Track>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_Track extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Track>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Track | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Track>;
}

/**
 * struct MusicItemCollection<RecordLabel>
 * @availability iOS 15.0+
 */
export interface MusicItemCollection_RecordLabel extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<RecordLabel>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_RecordLabel | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<RecordLabel>;
}

/**
 * struct MusicItemCollection<Curator>
 * @availability iOS 15.4+
 */
export interface MusicItemCollection_Curator extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Curator>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Curator | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Curator>;
}

/**
 * struct MusicItemCollection<RadioShow>
 * @availability iOS 15.4+
 */
export interface MusicItemCollection_RadioShow extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<RadioShow>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_RadioShow | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<RadioShow>;
}

/**
 * struct MusicItemCollection<Playlist.Entry>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_Playlist_Entry extends HybridObject<{ ios: "swift" }> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<Playlist.Entry>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_Playlist_Entry | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<Playlist_Entry>;
}

/**
 * struct MusicItemCollection<MusicLibrarySearchResponse.TopResult>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_MusicLibrarySearchResponse_TopResult extends HybridObject<{
  ios: "swift";
}> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicLibrarySearchResponse.TopResult>? */
  nextBatch(
    limit?: number,
  ): Promise<MusicItemCollection_MusicLibrarySearchResponse_TopResult | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<MusicLibrarySearchResponse_TopResult>;
}

/**
 * struct MusicItemCollection<RecentlyPlayedMusicItem>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_RecentlyPlayedMusicItem extends HybridObject<{
  ios: "swift";
}> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<RecentlyPlayedMusicItem>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_RecentlyPlayedMusicItem | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<RecentlyPlayedMusicItem>;
}

/**
 * struct MusicItemCollection<MusicPersonalRecommendation>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_MusicPersonalRecommendation extends HybridObject<{
  ios: "swift";
}> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicPersonalRecommendation>? */
  nextBatch(limit?: number): Promise<MusicItemCollection_MusicPersonalRecommendation | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<MusicPersonalRecommendation>;
}

/**
 * struct MusicItemCollection<MusicPersonalRecommendation.Item>
 * @availability iOS 16.0+
 */
export interface MusicItemCollection_MusicPersonalRecommendation_Item extends HybridObject<{
  ios: "swift";
}> {
  /** var title: String? { get } */
  readonly title?: string;
  /** var hasNextBatch: Bool { get } */
  readonly hasNextBatch: boolean;
  /** var description: String { get } */
  readonly description: string;
  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicPersonalRecommendation.Item>? */
  nextBatch(
    limit?: number,
  ): Promise<MusicItemCollection_MusicPersonalRecommendation_Item | undefined>;
  /** The elements of the RandomAccessCollection, in order. */
  toArray(): Array<MusicPersonalRecommendation_Item>;
}
