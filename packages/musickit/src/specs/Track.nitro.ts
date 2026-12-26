import type { HybridObject } from "react-native-nitro-modules";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { MusicVideo } from "./MusicVideo.nitro.ts";
import type { Song } from "./Song.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
} from "./MusicItemCollection.nitro.ts";
import type { Artwork, ContentRating, EditorialNotes, PreviewAsset } from "./MusicItem.nitro.ts";

/** enum Track: its case names, and "unknown" for Swift's `@unknown default`. */
export type Track_Case = "song" | "musicVideo" | "unknown";

/**
 * enum Track. The associated value is read through the property named after the case.
 * @availability iOS 15.0+
 */
export interface Track extends PlayableMusicItem {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: Track_Case;
  /** case song(Song) */
  readonly song?: Song;
  /** case musicVideo(MusicVideo) */
  readonly musicVideo?: MusicVideo;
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
  /** var discNumber: Int? { get } */
  readonly discNumber?: number;
  /** var duration: TimeInterval? { get } */
  readonly duration?: number;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var endTime: TimeInterval? { get } (iOS 26.4+; undefined before) */
  readonly endTime?: number;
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
  /** var startTime: TimeInterval? { get } (iOS 26.4+; undefined before) */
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
  /** var genres: MusicItemCollection<Genre>? { get } */
  readonly genres?: MusicItemCollection_Genre;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of enum Track. */
export interface Track_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Track;
}
