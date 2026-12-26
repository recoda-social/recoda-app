import type { HybridObject } from "react-native-nitro-modules";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Station } from "./Station.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicVideo,
} from "./MusicItemCollection.nitro.ts";
import type {
  Artwork,
  AudioVariant,
  ContentRating,
  EditorialNotes,
  MusicPropertySource,
  PreviewAsset,
} from "./MusicItem.nitro.ts";

/** The properties of PartialMusicProperty where Root == Song that `with(_:)` loads. */
export type PartialMusicAsyncProperty_Song =
  | "artistURL"
  | "albums"
  | "artists"
  | "genres"
  | "station"
  | "composers"
  | "musicVideos"
  | "audioVariants";

/**
 * struct Song
 * @availability iOS 15.0+
 */
export interface Song extends PlayableMusicItem {
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var albumTitle: String? { get } */
  readonly albumTitle?: string;
  /** var artistName: String { get } */
  readonly artistName: string;
  /** var artistURL: URL? { get } */
  readonly artistURL?: string;
  /** var attribution: String? { get } */
  readonly attribution?: string;
  /** var audioVariants: [AudioVariant]? { get } */
  readonly audioVariants?: Array<AudioVariant>;
  /** var composerName: String? { get } */
  readonly composerName?: string;
  /** var contentRating: ContentRating? { get } */
  readonly contentRating?: ContentRating;
  /** var discNumber: Int? { get } */
  readonly discNumber?: number;
  /** var duration: TimeInterval? { get } */
  readonly duration?: number;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var endTime: TimeInterval? { get } */
  readonly endTime?: number;
  /** var genreNames: [String] { get } */
  readonly genreNames: Array<string>;
  /** var hasLyrics: Bool { get } */
  readonly hasLyrics: boolean;
  /** var isAppleDigitalMaster: Bool? { get } */
  readonly isAppleDigitalMaster?: boolean;
  /** var isrc: String? { get } */
  readonly isrc?: string;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var movementCount: Int? { get } */
  readonly movementCount?: number;
  /** var movementName: String? { get } */
  readonly movementName?: string;
  /** var movementNumber: Int? { get } */
  readonly movementNumber?: number;
  /** var playCount: Int? { get } */
  readonly playCount?: number;
  /** var previewAssets: [PreviewAsset]? { get } */
  readonly previewAssets?: Array<PreviewAsset>;
  /** var releaseDate: Date? { get } */
  readonly releaseDate?: Date;
  /** var startTime: TimeInterval? { get } */
  readonly startTime?: number;
  /** var title: String { get } */
  readonly title: string;
  /** var trackNumber: Int? { get } */
  readonly trackNumber?: number;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var workName: String? { get } */
  readonly workName?: string;
  /** var albums: MusicItemCollection<Album>? { get } */
  readonly albums?: MusicItemCollection_Album;
  /** var artists: MusicItemCollection<Artist>? { get } */
  readonly artists?: MusicItemCollection_Artist;
  /** var composers: MusicItemCollection<Artist>? { get } */
  readonly composers?: MusicItemCollection_Artist;
  /** var genres: MusicItemCollection<Genre>? { get } */
  readonly genres?: MusicItemCollection_Genre;
  /** var station: Station? { get } */
  readonly station?: Station;
  /** var musicVideos: MusicItemCollection<MusicVideo>? { get } */
  readonly musicVideos?: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<Song>]) async throws -> Song */
  with(properties: Array<PartialMusicAsyncProperty_Song>): Promise<Song>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Song>], preferredSource: MusicPropertySource) async throws -> Song */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_Song>,
    preferredSource: MusicPropertySource,
  ): Promise<Song>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Song. */
export interface Song_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Song;
}
