import type { HybridObject } from "react-native-nitro-modules";
import type { Album, PartialMusicAsyncProperty_Album } from "./Album.nitro.ts";
import type { Artist, PartialMusicAsyncProperty_Artist } from "./Artist.nitro.ts";
import type { Curator, PartialMusicAsyncProperty_Curator } from "./Curator.nitro.ts";
import type { Genre } from "./Genre.nitro.ts";
import type { Artwork } from "./MusicItem.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Curator,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicCatalogSearchResponse_TopResult,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Playlist,
  MusicItemCollection_RadioShow,
  MusicItemCollection_RecordLabel,
  MusicItemCollection_Song,
  MusicItemCollection_Station,
} from "./MusicItemCollection.nitro.ts";
import type { MusicVideo, PartialMusicAsyncProperty_MusicVideo } from "./MusicVideo.nitro.ts";
import type { PartialMusicAsyncProperty_Playlist, Playlist } from "./Playlist.nitro.ts";
import type { PartialMusicAsyncProperty_RadioShow, RadioShow } from "./RadioShow.nitro.ts";
import type { PartialMusicAsyncProperty_RecordLabel, RecordLabel } from "./RecordLabel.nitro.ts";
import type { PartialMusicAsyncProperty_Song, Song } from "./Song.nitro.ts";
import type { Station } from "./Station.nitro.ts";

/** A type conforming to MusicCatalogSearchable, passed as the type itself (`Song.self`). */
export type MusicCatalogSearchable_Type =
  | "Song"
  | "Album"
  | "Artist"
  | "Playlist"
  | "Curator"
  | "MusicVideo"
  | "RadioShow"
  | "RecordLabel"
  | "Station";

/**
 * struct MusicCatalogResourceRequestOption
 * @availability iOS 26.4+
 */
export interface MusicCatalogResourceRequestOption extends HybridObject<{ ios: "swift" }> {
  /** var description: String { get } */
  readonly description: string;
}

/** The static members of struct MusicCatalogResourceRequestOption. */
export interface MusicCatalogResourceRequestOption_Static extends HybridObject<{ ios: "swift" }> {
  /** static let findEquivalents: MusicCatalogResourceRequestOption (undefined before iOS 26.4) */
  readonly findEquivalents?: MusicCatalogResourceRequestOption;
}

/** The key paths of the item types' filter protocols (SongFilter, AlbumFilter, ...), by property name. */
export type MusicItemFilter_KeyPath = "id" | "isrc" | "upc";

/**
 * struct MusicCatalogSearchRequest
 * @availability iOS 15.0+
 */
export interface MusicCatalogSearchRequest extends HybridObject<{ ios: "swift" }> {
  /** let term: String */
  readonly term: string;
  /** var types: [any MusicCatalogSearchable.Type] { get } */
  readonly types: Array<MusicCatalogSearchable_Type>;
  /** var limit: Int? */
  limit?: number;
  /** var offset: Int? */
  offset?: number;
  /** var includeTopResults: Bool (iOS 16.0+) */
  includeTopResults: boolean;
  /** func response() async throws -> MusicCatalogSearchResponse */
  response(): Promise<MusicCatalogSearchResponse>;
}

/** The static members of struct MusicCatalogSearchRequest. */
export interface MusicCatalogSearchRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init(term: String, types: [any MusicCatalogSearchable.Type]) (named init_ because init is a Swift keyword) */
  init_(term: string, types: Array<MusicCatalogSearchable_Type>): MusicCatalogSearchRequest;
}

/**
 * enum MusicCatalogSearchResponse.TopResult: its case names, and "unknown" for Swift's `@unknown default`
 * @availability iOS 16.0+
 */
export type MusicCatalogSearchResponse_TopResult_Case =
  | "album"
  | "artist"
  | "curator"
  | "musicVideo"
  | "playlist"
  | "radioShow"
  | "recordLabel"
  | "song"
  | "station"
  | "unknown";

/**
 * enum MusicCatalogSearchResponse.TopResult. The associated value is read through the
 * property named after the case (`song` for `.song(Song)`).
 * @availability iOS 16.0+
 */
export interface MusicCatalogSearchResponse_TopResult extends HybridObject<{ ios: "swift" }> {
  /** var id: MusicItemID { get } */
  readonly id: string;
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: MusicCatalogSearchResponse_TopResult_Case;
  /** var title: String { get } */
  readonly title: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** case album(Album) */
  readonly album?: Album;
  /** case artist(Artist) */
  readonly artist?: Artist;
  /** case curator(Curator) */
  readonly curator?: Curator;
  /** case musicVideo(MusicVideo) */
  readonly musicVideo?: MusicVideo;
  /** case playlist(Playlist) */
  readonly playlist?: Playlist;
  /** case radioShow(RadioShow) */
  readonly radioShow?: RadioShow;
  /** case recordLabel(RecordLabel) */
  readonly recordLabel?: RecordLabel;
  /** case song(Song) */
  readonly song?: Song;
  /** case station(Station) */
  readonly station?: Station;
}

/**
 * struct MusicCatalogSearchResponse
 * @availability iOS 15.0+
 */
export interface MusicCatalogSearchResponse extends HybridObject<{ ios: "swift" }> {
  /** let albums: MusicItemCollection<Album> */
  readonly albums: MusicItemCollection_Album;
  /** let artists: MusicItemCollection<Artist> */
  readonly artists: MusicItemCollection_Artist;
  /** let curators: MusicItemCollection<Curator> */
  readonly curators: MusicItemCollection_Curator;
  /** let musicVideos: MusicItemCollection<MusicVideo> */
  readonly musicVideos: MusicItemCollection_MusicVideo;
  /** let playlists: MusicItemCollection<Playlist> */
  readonly playlists: MusicItemCollection_Playlist;
  /** let radioShows: MusicItemCollection<RadioShow> */
  readonly radioShows: MusicItemCollection_RadioShow;
  /** let recordLabels: MusicItemCollection<RecordLabel> */
  readonly recordLabels: MusicItemCollection_RecordLabel;
  /** let songs: MusicItemCollection<Song> */
  readonly songs: MusicItemCollection_Song;
  /** let stations: MusicItemCollection<Station> */
  readonly stations: MusicItemCollection_Station;
  /** let topResults: MusicItemCollection<MusicCatalogSearchResponse.TopResult> (iOS 16.0+) */
  readonly topResults: MusicItemCollection_MusicCatalogSearchResponse_TopResult;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicCatalogResourceRequest<Song>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Song extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<Song>] */
  properties: Array<PartialMusicAsyncProperty_Song>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Song> */
  response(): Promise<MusicCatalogResourceResponse_Song>;
}

/**
 * struct MusicCatalogResourceResponse<Song>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Song extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Song> */
  readonly items: MusicItemCollection_Song;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Song? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Song | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Album>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Album extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<Album>] */
  properties: Array<PartialMusicAsyncProperty_Album>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Album> */
  response(): Promise<MusicCatalogResourceResponse_Album>;
}

/**
 * struct MusicCatalogResourceResponse<Album>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Album extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Album> */
  readonly items: MusicItemCollection_Album;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Album? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Album | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Artist>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Artist extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<Artist>] */
  properties: Array<PartialMusicAsyncProperty_Artist>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Artist> */
  response(): Promise<MusicCatalogResourceResponse_Artist>;
}

/**
 * struct MusicCatalogResourceResponse<Artist>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Artist extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Artist> */
  readonly items: MusicItemCollection_Artist;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Artist? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Artist | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Playlist>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Playlist extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<Playlist>] */
  properties: Array<PartialMusicAsyncProperty_Playlist>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Playlist> */
  response(): Promise<MusicCatalogResourceResponse_Playlist>;
}

/**
 * struct MusicCatalogResourceResponse<Playlist>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Playlist extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Playlist> */
  readonly items: MusicItemCollection_Playlist;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Playlist? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Playlist | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Genre>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Genre extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  // PartialMusicAsyncProperty<Genre> has no values, so `properties` is left out (docs/adr/0032).
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Genre> */
  response(): Promise<MusicCatalogResourceResponse_Genre>;
}

/**
 * struct MusicCatalogResourceResponse<Genre>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Genre extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Genre> */
  readonly items: MusicItemCollection_Genre;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Genre? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Genre | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Station>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_Station extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  // PartialMusicAsyncProperty<Station> has no values, so `properties` is left out (docs/adr/0032).
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Station> */
  response(): Promise<MusicCatalogResourceResponse_Station>;
}

/**
 * struct MusicCatalogResourceResponse<Station>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_Station extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Station> */
  readonly items: MusicItemCollection_Station;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Station? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Station | undefined;
}

/**
 * struct MusicCatalogResourceRequest<MusicVideo>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_MusicVideo extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<MusicVideo>] */
  properties: Array<PartialMusicAsyncProperty_MusicVideo>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<MusicVideo> */
  response(): Promise<MusicCatalogResourceResponse_MusicVideo>;
}

/**
 * struct MusicCatalogResourceResponse<MusicVideo>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_MusicVideo extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<MusicVideo> */
  readonly items: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> MusicVideo? (iOS 27.0+; a MusicKitError before) */
  item(id: string): MusicVideo | undefined;
}

/**
 * struct MusicCatalogResourceRequest<RecordLabel>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceRequest_RecordLabel extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<RecordLabel>] */
  properties: Array<PartialMusicAsyncProperty_RecordLabel>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<RecordLabel> */
  response(): Promise<MusicCatalogResourceResponse_RecordLabel>;
}

/**
 * struct MusicCatalogResourceResponse<RecordLabel>
 * @availability iOS 15.0+
 */
export interface MusicCatalogResourceResponse_RecordLabel extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<RecordLabel> */
  readonly items: MusicItemCollection_RecordLabel;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> RecordLabel? (iOS 27.0+; a MusicKitError before) */
  item(id: string): RecordLabel | undefined;
}

/**
 * struct MusicCatalogResourceRequest<Curator>
 * @availability iOS 15.4+
 */
export interface MusicCatalogResourceRequest_Curator extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<Curator>] */
  properties: Array<PartialMusicAsyncProperty_Curator>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<Curator> */
  response(): Promise<MusicCatalogResourceResponse_Curator>;
}

/**
 * struct MusicCatalogResourceResponse<Curator>
 * @availability iOS 15.4+
 */
export interface MusicCatalogResourceResponse_Curator extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<Curator> */
  readonly items: MusicItemCollection_Curator;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> Curator? (iOS 27.0+; a MusicKitError before) */
  item(id: string): Curator | undefined;
}

/**
 * struct MusicCatalogResourceRequest<RadioShow>
 * @availability iOS 15.4+
 */
export interface MusicCatalogResourceRequest_RadioShow extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var properties: [PartialMusicAsyncProperty<RadioShow>] */
  properties: Array<PartialMusicAsyncProperty_RadioShow>;
  /** var options: [MusicCatalogResourceRequestOption] (iOS 26.4+; empty and not settable before) */
  options: Array<MusicCatalogResourceRequestOption>;
  /** func response() async throws -> MusicCatalogResourceResponse<RadioShow> */
  response(): Promise<MusicCatalogResourceResponse_RadioShow>;
}

/**
 * struct MusicCatalogResourceResponse<RadioShow>
 * @availability iOS 15.4+
 */
export interface MusicCatalogResourceResponse_RadioShow extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<RadioShow> */
  readonly items: MusicItemCollection_RadioShow;
  /** var description: String { get } */
  readonly description: string;
  /** func item(for id: MusicItemID) -> RadioShow? (iOS 27.0+; a MusicKitError before) */
  item(id: string): RadioShow | undefined;
}

/**
 * The static members of struct MusicCatalogResourceRequest<MusicItemType>, one set of
 * inits per item type it is made concrete for (docs/adr/0032).
 */
export interface MusicCatalogResourceRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init() where MusicItemType: MusicCatalogTopLevelResourceRequesting (only Genre) */
  init_Genre(): MusicCatalogResourceRequest_Genre;
  /** init(matching: KeyPath<SongFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Song(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Song;
  /** init(matching: KeyPath<SongFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Song(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Song;
  /** init(matching: KeyPath<AlbumFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Album(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Album;
  /** init(matching: KeyPath<AlbumFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Album(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Album;
  /** init(matching: KeyPath<ArtistFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Artist(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Artist;
  /** init(matching: KeyPath<ArtistFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Artist(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Artist;
  /** init(matching: KeyPath<PlaylistFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Playlist(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Playlist;
  /** init(matching: KeyPath<PlaylistFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Playlist(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Playlist;
  /** init(matching: KeyPath<GenreFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Genre(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Genre;
  /** init(matching: KeyPath<GenreFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Genre(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Genre;
  /** init(matching: KeyPath<StationFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Station(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Station;
  /** init(matching: KeyPath<StationFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Station(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Station;
  /** init(matching: KeyPath<MusicVideoFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_MusicVideo(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_MusicVideo;
  /** init(matching: KeyPath<MusicVideoFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_MusicVideo(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_MusicVideo;
  /** init(matching: KeyPath<RecordLabelFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_RecordLabel(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_RecordLabel;
  /** init(matching: KeyPath<RecordLabelFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_RecordLabel(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_RecordLabel;
  /** init(matching: KeyPath<CuratorFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_Curator(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_Curator;
  /** init(matching: KeyPath<CuratorFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_Curator(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_Curator;
  /** init(matching: KeyPath<RadioShowFilter, Value>, equalTo: Value) */
  initMatchingEqualTo_RadioShow(
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): MusicCatalogResourceRequest_RadioShow;
  /** init(matching: KeyPath<RadioShowFilter, Value>, memberOf: [Value]) */
  initMatchingMemberOf_RadioShow(
    keyPath: MusicItemFilter_KeyPath,
    values: Array<string>,
  ): MusicCatalogResourceRequest_RadioShow;
}
