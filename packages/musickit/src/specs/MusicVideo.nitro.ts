import type { HybridObject } from "react-native-nitro-modules";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Song,
} from "./MusicItemCollection.nitro.ts";
import type { PlayParameters } from "./PlayParameters.nitro.ts";
import type {
  Artwork,
  ContentRating,
  EditorialNotes,
  MusicPropertySource,
  PreviewAsset,
} from "./MusicItem.nitro.ts";

/** The properties of PartialMusicProperty where Root == MusicVideo that `with(_:)` loads. */
export type PartialMusicAsyncProperty_MusicVideo =
  | "artistURL"
  | "albums"
  | "artists"
  | "genres"
  | "songs"
  | "moreByArtist"
  | "moreInGenre";

/**
 * struct MusicVideo
 * @availability iOS 15.0+
 */
export interface MusicVideo extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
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
  /** var endTime: TimeInterval? { get } (iOS 26.4+; undefined before) */
  readonly endTime?: number;
  /** var genreNames: [String] { get } */
  readonly genreNames: Array<string>;
  /** var has4K: Bool? { get } */
  readonly has4K?: boolean;
  /** var hasHDR: Bool? { get } */
  readonly hasHDR?: boolean;
  /** var isPreview: Bool { get } */
  readonly isPreview: boolean;
  /** var isrc: String? { get } */
  readonly isrc?: string;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var playCount: Int? { get } */
  readonly playCount?: number;
  /** var playParameters: PlayParameters? { get } */
  readonly playParameters?: PlayParameters;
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
  /** var songs: MusicItemCollection<Song>? { get } */
  readonly songs?: MusicItemCollection_Song;
  /** var moreByArtist: MusicItemCollection<MusicVideo>? { get } */
  readonly moreByArtist?: MusicItemCollection_MusicVideo;
  /** var moreInGenre: MusicItemCollection<MusicVideo>? { get } */
  readonly moreInGenre?: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<MusicVideo>]) async throws -> MusicVideo */
  with(properties: Array<PartialMusicAsyncProperty_MusicVideo>): Promise<MusicVideo>;
  /** func with(_ properties: [PartialMusicAsyncProperty<MusicVideo>], preferredSource: MusicPropertySource) async throws -> MusicVideo */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_MusicVideo>,
    preferredSource: MusicPropertySource,
  ): Promise<MusicVideo>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct MusicVideo. */
export interface MusicVideo_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): MusicVideo;
}
