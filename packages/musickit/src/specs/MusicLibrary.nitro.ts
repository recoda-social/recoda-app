import type { HybridObject } from "react-native-nitro-modules";
import type { Album } from "./Album.nitro.ts";
import type { Artist } from "./Artist.nitro.ts";
import type { Genre } from "./Genre.nitro.ts";
import type { Artwork } from "./MusicItem.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicLibrarySearchResponse_TopResult,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Playlist,
  MusicItemCollection_Playlist_Entry,
  MusicItemCollection_Song,
  MusicItemCollection_Track,
} from "./MusicItemCollection.nitro.ts";
import type { MusicVideo } from "./MusicVideo.nitro.ts";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Playlist } from "./Playlist.nitro.ts";
import type { Song } from "./Song.nitro.ts";

// The library requests are generic over one or two item types, and their filters take key
// paths. One spec stands for every specialization, with the types passed as names, so the
// Swift side shares the key path code (docs/adr/0032).

/** A type conforming to MusicLibraryRequestable, passed as the type itself (`Song.self`). */
export type MusicLibraryRequestable_Type =
  | "Album"
  | "Artist"
  | "Genre"
  | "MusicVideo"
  | "Playlist"
  | "Playlist_Entry"
  | "Song"
  | "Track";

/** A type conforming to MusicLibrarySectionRequestable, passed as the type itself. */
export type MusicLibrarySectionRequestable_Type =
  | "TitledSection"
  | "Album"
  | "Artist"
  | "Genre"
  | "Playlist";

/** A type conforming to MusicLibrarySearchable, passed as the type itself. */
export type MusicLibrarySearchable_Type = "Album" | "Artist" | "MusicVideo" | "Playlist" | "Song";

/** The key paths of the Library<Item>Filter protocols, by property name. */
export type MusicLibraryFilter_KeyPath =
  | "id"
  | "isCompilation"
  | "artists"
  | "genres"
  | "title"
  | "artistName"
  | "playlists"
  | "name"
  | "albums"
  | "albumTitle"
  | "composerName";

/** The key paths of the Library<Item>SortProperties protocols, by property name. */
export type MusicLibrarySortProperties_KeyPath =
  | "artistName"
  | "releaseDate"
  | "title"
  | "trackCount"
  | "lastPlayedDate"
  | "libraryAddedDate"
  | "albumCount"
  | "name"
  | "albumTitle"
  | "duration"
  | "playCount"
  | "trackNumber"
  | "composerName"
  | "discNumber";

/**
 * enum MusicLibrary.Error (its raw values; the error's code in MusicKitError)
 * @availability iOS 16.1+
 */
export type MusicLibrary_Error =
  | "unknown"
  | "permissionDenied"
  | "unableToAddItem"
  | "itemAlreadyAdded"
  | "playlistNotInLibrary"
  | "addToPlaylistFailed"
  | "createPlaylistFailed"
  | "editPlaylistFailed";

/**
 * struct MusicLibraryResponse<MusicItemType>
 * @availability iOS 16.0+
 */
export interface MusicLibraryResponse extends HybridObject<{ ios: "swift" }> {
  /** The MusicItemType it was made for */
  readonly musicItemType: MusicLibraryRequestable_Type;
  // let items: MusicItemCollection<MusicItemType>, in the property for MusicItemType
  /** items, when MusicItemType is Album */
  readonly albums?: MusicItemCollection_Album;
  /** items, when MusicItemType is Artist */
  readonly artists?: MusicItemCollection_Artist;
  /** items, when MusicItemType is Genre */
  readonly genres?: MusicItemCollection_Genre;
  /** items, when MusicItemType is MusicVideo */
  readonly musicVideos?: MusicItemCollection_MusicVideo;
  /** items, when MusicItemType is Playlist */
  readonly playlists?: MusicItemCollection_Playlist;
  /** items, when MusicItemType is Playlist.Entry */
  readonly playlistEntries?: MusicItemCollection_Playlist_Entry;
  /** items, when MusicItemType is Song */
  readonly songs?: MusicItemCollection_Song;
  /** items, when MusicItemType is Track */
  readonly tracks?: MusicItemCollection_Track;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicLibraryRequest<MusicItemType>
 * @availability iOS 16.0+
 */
export interface MusicLibraryRequest extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int */
  limit: number;
  /** var offset: Int */
  offset: number;
  /** var includeOnlyDownloadedContent: Bool */
  includeOnlyDownloadedContent: boolean;
  /** mutating func filter(matching keyPath: KeyPath<MusicItemType.LibraryFilter, String or String?>, contains text: String) */
  filterMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: string): void;
  /** mutating func filter<RelatedMusicItemType>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, MusicItemCollection<RelatedMusicItemType>?>, contains relatedItem: RelatedMusicItemType) */
  filterMatchingContainsRelatedItem(
    keyPath: MusicLibraryFilter_KeyPath,
    relatedItem: Album | Artist | Genre | Playlist,
  ): void;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value or Value?>, equalTo value: Value?) where Value: MusicLibraryRequestFilterValueEquatable (String or MusicItemID) */
  filterMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value?: string): void;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filterMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value?: boolean): void;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, memberOf values: [Value]) where Value: MusicLibraryRequestFilterValueMembershipComparable (MusicItemID) */
  filterMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: Array<string>): void;
  /** mutating func filter(text: String) */
  filterText(text: string): void;
  /** mutating func sort<Value>(by keyPath: KeyPath<MusicItemType.LibrarySortProperties, Value>, ascending: Bool) */
  sortBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: boolean): void;
  /** func response() async throws -> MusicLibraryResponse<MusicItemType> */
  response(): Promise<MusicLibraryResponse>;
}

/** The initializer of struct MusicLibraryRequest<MusicItemType>. */
export interface MusicLibraryRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init() (named init_ because init is a Swift keyword) */
  init_(musicItemType: MusicLibraryRequestable_Type): MusicLibraryRequest;
}

/**
 * struct TitledSection
 * @availability iOS 16.0+
 */
export interface TitledSection extends HybridObject<{ ios: "swift" }> {
  /** var id: MusicItemID { get } */
  readonly id: string;
  /** let title: String */
  readonly title: string;
}

/**
 * struct MusicLibrarySection<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export interface MusicLibrarySection extends HybridObject<{ ios: "swift" }> {
  /** var id: MusicItemID { get } */
  readonly id: string;
  // subscript<T>(dynamicMember keyPath: KeyPath<SectionType, T>) -> T reads the SectionType
  // value, which is in the property for SectionType.
  /** the SectionType value, when SectionType is TitledSection */
  readonly titledSection?: TitledSection;
  /** the SectionType value, when SectionType is Album */
  readonly album?: Album;
  /** the SectionType value, when SectionType is Artist */
  readonly artist?: Artist;
  /** the SectionType value, when SectionType is Genre */
  readonly genre?: Genre;
  /** the SectionType value, when SectionType is Playlist */
  readonly playlist?: Playlist;
  // let items: MusicItemCollection<MusicItemType>, in the property for MusicItemType
  /** items, when MusicItemType is Album */
  readonly albums?: MusicItemCollection_Album;
  /** items, when MusicItemType is Artist */
  readonly artists?: MusicItemCollection_Artist;
  /** items, when MusicItemType is Genre */
  readonly genres?: MusicItemCollection_Genre;
  /** items, when MusicItemType is MusicVideo */
  readonly musicVideos?: MusicItemCollection_MusicVideo;
  /** items, when MusicItemType is Playlist */
  readonly playlists?: MusicItemCollection_Playlist;
  /** items, when MusicItemType is Playlist.Entry */
  readonly playlistEntries?: MusicItemCollection_Playlist_Entry;
  /** items, when MusicItemType is Song */
  readonly songs?: MusicItemCollection_Song;
  /** items, when MusicItemType is Track */
  readonly tracks?: MusicItemCollection_Track;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicLibrarySectionedResponse<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export interface MusicLibrarySectionedResponse extends HybridObject<{ ios: "swift" }> {
  /** let sections: [MusicLibrarySection<SectionType, MusicItemType>] */
  readonly sections: Array<MusicLibrarySection>;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicLibrarySectionedRequest<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export interface MusicLibrarySectionedRequest extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int */
  limit: number;
  /** var offset: Int */
  offset: number;
  /** var includeOnlyDownloadedContent: Bool */
  includeOnlyDownloadedContent: boolean;
  /** mutating func filterItems(matching keyPath: KeyPath<MusicItemType.LibraryFilter, String or String?>, contains text: String) */
  filterItemsMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: string): void;
  /** mutating func filterItems<RelatedMusicItemType>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, MusicItemCollection<RelatedMusicItemType>?>, contains relatedItem: RelatedMusicItemType) */
  filterItemsMatchingContainsRelatedItem(
    keyPath: MusicLibraryFilter_KeyPath,
    relatedItem: Album | Artist | Genre | Playlist,
  ): void;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value or Value?>, equalTo value: Value?) where Value: MusicLibraryRequestFilterValueEquatable (String or MusicItemID) */
  filterItemsMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value?: string): void;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filterItemsMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value?: boolean): void;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, memberOf values: [Value]) where Value: MusicLibraryRequestFilterValueMembershipComparable (MusicItemID) */
  filterItemsMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: Array<string>): void;
  /** mutating func filterItems(text: String) */
  filterItemsText(text: string): void;
  /** mutating func sortItems<Value>(by keyPath: KeyPath<MusicItemType.LibrarySortProperties, Value>, ascending: Bool) */
  sortItemsBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: boolean): void;
  /** mutating func filterSections(matching keyPath: KeyPath<SectionType.LibraryFilter, String or String?>, contains text: String) */
  filterSectionsMatchingContains(keyPath: MusicLibraryFilter_KeyPath, text: string): void;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Value or Value?>, equalTo value: Value?) where Value: MusicLibraryRequestFilterValueEquatable (String or MusicItemID) */
  filterSectionsMatchingEqualTo(keyPath: MusicLibraryFilter_KeyPath, value?: string): void;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filterSectionsMatchingEqualToBool(keyPath: MusicLibraryFilter_KeyPath, value?: boolean): void;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Value>, memberOf values: [Value]) where Value: MusicLibraryRequestFilterValueMembershipComparable (MusicItemID) */
  filterSectionsMatchingMemberOf(keyPath: MusicLibraryFilter_KeyPath, values: Array<string>): void;
  /** mutating func filterSections(text: String) */
  filterSectionsText(text: string): void;
  /** mutating func sortSections<Value>(by keyPath: KeyPath<SectionType.LibrarySortProperties, Value>, ascending: Bool) */
  sortSectionsBy(keyPath: MusicLibrarySortProperties_KeyPath, ascending: boolean): void;
  /** func response() async throws -> MusicLibrarySectionedResponse<SectionType, MusicItemType> */
  response(): Promise<MusicLibrarySectionedResponse>;
}

/** The initializer of struct MusicLibrarySectionedRequest<SectionType, MusicItemType>. */
export interface MusicLibrarySectionedRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init() (named init_ because init is a Swift keyword) */
  init_(
    sectionType: MusicLibrarySectionRequestable_Type,
    musicItemType: MusicLibraryRequestable_Type,
  ): MusicLibrarySectionedRequest;
}

/** enum MusicLibrarySearchResponse.TopResult: its case names, and "unknown" for Swift's `@unknown default`. */
export type MusicLibrarySearchResponse_TopResult_Case =
  | "album"
  | "artist"
  | "musicVideo"
  | "playlist"
  | "song"
  | "unknown";

/**
 * enum MusicLibrarySearchResponse.TopResult. The associated value is read through the property
 * named after the case.
 * @availability iOS 16.0+
 */
export interface MusicLibrarySearchResponse_TopResult extends HybridObject<{ ios: "swift" }> {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: MusicLibrarySearchResponse_TopResult_Case;
  /** var id: MusicItemID { get } */
  readonly id: string;
  /** var title: String { get } */
  readonly title: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** case album(Album) */
  readonly album?: Album;
  /** case artist(Artist) */
  readonly artist?: Artist;
  /** case musicVideo(MusicVideo) */
  readonly musicVideo?: MusicVideo;
  /** case playlist(Playlist) */
  readonly playlist?: Playlist;
  /** case song(Song) */
  readonly song?: Song;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/**
 * struct MusicLibrarySearchResponse
 * @availability iOS 16.0+
 */
export interface MusicLibrarySearchResponse extends HybridObject<{ ios: "swift" }> {
  /** let albums: MusicItemCollection<Album> */
  readonly albums: MusicItemCollection_Album;
  /** let artists: MusicItemCollection<Artist> */
  readonly artists: MusicItemCollection_Artist;
  /** let musicVideos: MusicItemCollection<MusicVideo> */
  readonly musicVideos: MusicItemCollection_MusicVideo;
  /** let playlists: MusicItemCollection<Playlist> */
  readonly playlists: MusicItemCollection_Playlist;
  /** let songs: MusicItemCollection<Song> */
  readonly songs: MusicItemCollection_Song;
  /** let topResults: MusicItemCollection<MusicLibrarySearchResponse.TopResult> */
  readonly topResults: MusicItemCollection_MusicLibrarySearchResponse_TopResult;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicLibrarySearchRequest
 * @availability iOS 16.0+
 */
export interface MusicLibrarySearchRequest extends HybridObject<{ ios: "swift" }> {
  /** let term: String */
  readonly term: string;
  /** var types: [any MusicLibrarySearchable.Type] { get } */
  readonly types: Array<MusicLibrarySearchable_Type>;
  /** var includeTopResults: Bool */
  includeTopResults: boolean;
  /** var limit: Int */
  limit: number;
  /** func response() async throws -> MusicLibrarySearchResponse */
  response(): Promise<MusicLibrarySearchResponse>;
}

/** The static members of struct MusicLibrarySearchRequest. */
export interface MusicLibrarySearchRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init(term: String, types: [any MusicLibrarySearchable.Type]) */
  init_(term: string, types: Array<MusicLibrarySearchable_Type>): MusicLibrarySearchRequest;
}

/**
 * class MusicLibrary. MusicLibraryAddable and MusicPlaylistAddable have no members, so an item of
 * those types is passed as the spec it has (PlayableMusicItem, or MusicVideo, which is not playable).
 * @availability iOS 16.0+
 */
export interface MusicLibrary extends HybridObject<{ ios: "swift" }> {
  /** func add<MusicItemType>(_ item: MusicItemType) async throws where MusicItemType: MusicLibraryAddable */
  add(item: PlayableMusicItem | MusicVideo): Promise<void>;
  /** func add<MusicItemType>(_ item: MusicItemType, to playlist: Playlist) async throws -> Playlist where MusicItemType: MusicPlaylistAddable */
  addTo(item: PlayableMusicItem | MusicVideo, playlist: Playlist): Promise<Playlist>;
  /** func createPlaylist(name: String, description: String? = nil, authorDisplayName: String? = nil) async throws -> Playlist */
  createPlaylist(name: string, description?: string, authorDisplayName?: string): Promise<Playlist>;
  /** func createPlaylist<S>(name: String, description: String? = nil, authorDisplayName: String? = nil, items: S) async throws -> Playlist where S.Element: MusicPlaylistAddable */
  createPlaylistItems(
    name: string,
    description: string | undefined,
    authorDisplayName: string | undefined,
    items: Array<PlayableMusicItem | MusicVideo>,
  ): Promise<Playlist>;
  /** func edit(_ playlist: Playlist, name: String? = nil, description: String? = nil, authorDisplayName: String? = nil) async throws -> Playlist */
  edit(
    playlist: Playlist,
    name?: string,
    description?: string,
    authorDisplayName?: string,
  ): Promise<Playlist>;
  /** func edit<S>(_ playlist: Playlist, name: String? = nil, description: String? = nil, authorDisplayName: String? = nil, items: S) async throws -> Playlist where S.Element: MusicPlaylistAddable */
  editItems(
    playlist: Playlist,
    name: string | undefined,
    description: string | undefined,
    authorDisplayName: string | undefined,
    items: Array<PlayableMusicItem | MusicVideo>,
  ): Promise<Playlist>;
}

/** The static members of class MusicLibrary. */
export interface MusicLibrary_Static extends HybridObject<{ ios: "swift" }> {
  /** static let shared: MusicLibrary */
  readonly shared: MusicLibrary;
}
