import type { HybridObject } from "react-native-nitro-modules";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Song } from "./Song.nitro.ts";
import type { MusicVideo } from "./MusicVideo.nitro.ts";
import type { RadioShow } from "./RadioShow.nitro.ts";
import type { Curator } from "./Curator.nitro.ts";
import type {
  MusicItemCollection_Artist,
  MusicItemCollection_Playlist,
  MusicItemCollection_Playlist_Entry,
  MusicItemCollection_Track,
} from "./MusicItemCollection.nitro.ts";
import type {
  Artwork,
  ContentRating,
  EditorialNotes,
  MusicPropertySource,
  PreviewAsset,
} from "./MusicItem.nitro.ts";

/**
 * enum Playlist.Kind
 * @availability iOS 15.0+
 */
export type Playlist_Kind = "editorial" | "external" | "personalMix" | "replay" | "userShared";

/** The properties of PartialMusicProperty where Root == Playlist that `with(_:)` loads. */
export type PartialMusicAsyncProperty_Playlist =
  | "tracks"
  | "featuredArtists"
  | "moreByCurator"
  | "curator"
  | "entries"
  | "radioShow";

/**
 * struct Playlist
 * @availability iOS 15.0+
 */
export interface Playlist extends PlayableMusicItem {
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var curatorName: String? { get } */
  readonly curatorName?: string;
  /** var isChart: Bool? { get } */
  readonly isChart?: boolean;
  /** var kind: Playlist.Kind? { get } */
  readonly kind?: Playlist_Kind;
  /** var lastModifiedDate: Date? { get } */
  readonly lastModifiedDate?: Date;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var name: String { get } (named name_ here because HybridObject has a `name`; the facade exposes it as `name`) */
  readonly name_: string;
  /** var shortDescription: String? { get } */
  readonly shortDescription?: string;
  /** var standardDescription: String? { get } */
  readonly standardDescription?: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var featuredArtists: MusicItemCollection<Artist>? { get } */
  readonly featuredArtists?: MusicItemCollection_Artist;
  /** var moreByCurator: MusicItemCollection<Playlist>? { get } */
  readonly moreByCurator?: MusicItemCollection_Playlist;
  /** var curator: Curator? { get } */
  readonly curator?: Curator;
  /** var entries: MusicItemCollection<Playlist.Entry>? { get } */
  readonly entries?: MusicItemCollection_Playlist_Entry;
  /** var radioShow: RadioShow? { get } */
  readonly radioShow?: RadioShow;
  /** var tracks: MusicItemCollection<Track>? { get } */
  readonly tracks?: MusicItemCollection_Track;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<Playlist>]) async throws -> Playlist */
  with(properties: Array<PartialMusicAsyncProperty_Playlist>): Promise<Playlist>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Playlist>], preferredSource: MusicPropertySource) async throws -> Playlist */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_Playlist>,
    preferredSource: MusicPropertySource,
  ): Promise<Playlist>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Playlist. */
export interface Playlist_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Playlist;
}

/**
 * struct Playlist.Entry
 * @availability iOS 16.0+
 */
export interface Playlist_Entry extends PlayableMusicItem {
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var albumTitle: String? { get } */
  readonly albumTitle?: string;
  /** var artistName: String { get } */
  readonly artistName: string;
  /** var artistURL: URL? { get } */
  readonly artistURL?: string;
  /** var contentRating: ContentRating? { get } */
  readonly contentRating?: ContentRating;
  /** var duration: TimeInterval? { get } */
  readonly duration?: number;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var genreNames: [String] { get } */
  readonly genreNames: Array<string>;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var playCount: Int? { get } */
  readonly playCount?: number;
  /** var isrc: String? { get } */
  readonly isrc?: string;
  /** var item: Playlist.Entry.Item? { get } */
  readonly item?: Playlist_Entry_Item;
  /** var position: Int { get } */
  readonly position: number;
  /** var previewAssets: [PreviewAsset]? { get } */
  readonly previewAssets?: Array<PreviewAsset>;
  /** var releaseDate: Date? { get } */
  readonly releaseDate?: Date;
  /** var title: String { get } */
  readonly title: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Playlist.Entry. */
export interface Playlist_Entry_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Playlist_Entry;
}

/** enum Playlist.Entry.Item: its case names, and "unknown" for Swift's `@unknown default`. */
export type Playlist_Entry_Item_Case = "musicVideo" | "song" | "unknown";

/**
 * enum Playlist.Entry.Item. The associated value is read through the property named after the case.
 * @availability iOS 16.0+
 */
export interface Playlist_Entry_Item extends PlayableMusicItem {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: Playlist_Entry_Item_Case;
  /** case musicVideo(MusicVideo) */
  readonly musicVideo?: MusicVideo;
  /** case song(Song) */
  readonly song?: Song;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var albumTitle: String? { get } */
  readonly albumTitle?: string;
  /** var artistName: String { get } */
  readonly artistName: string;
  /** var artistURL: URL? { get } */
  readonly artistURL?: string;
  /** var contentRating: ContentRating? { get } */
  readonly contentRating?: ContentRating;
  /** var duration: TimeInterval? { get } */
  readonly duration?: number;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var genreNames: [String] { get } */
  readonly genreNames: Array<string>;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var isrc: String? { get } */
  readonly isrc?: string;
  /** var playCount: Int? { get } */
  readonly playCount?: number;
  /** var previewAssets: [PreviewAsset]? { get } */
  readonly previewAssets?: Array<PreviewAsset>;
  /** var releaseDate: Date? { get } */
  readonly releaseDate?: Date;
  /** var title: String { get } */
  readonly title: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of enum Playlist.Entry.Item. */
export interface Playlist_Entry_Item_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Playlist_Entry_Item;
}
