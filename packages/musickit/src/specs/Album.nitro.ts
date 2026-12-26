import type { HybridObject } from "react-native-nitro-modules";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Playlist,
  MusicItemCollection_RecordLabel,
  MusicItemCollection_Track,
} from "./MusicItemCollection.nitro.ts";
import type {
  Artwork,
  AudioVariant,
  ContentRating,
  EditorialNotes,
  MusicPropertySource,
} from "./MusicItem.nitro.ts";

/** The properties of PartialMusicProperty where Root == Album that `with(_:)` loads. */
export type PartialMusicAsyncProperty_Album =
  | "artistURL"
  | "artists"
  | "genres"
  | "tracks"
  | "recordLabels"
  | "appearsOn"
  | "otherVersions"
  | "relatedAlbums"
  | "relatedVideos"
  | "audioVariants";

/**
 * struct Album
 * @availability iOS 15.0+
 */
export interface Album extends PlayableMusicItem {
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var artistName: String { get } */
  readonly artistName: string;
  /** var artistURL: URL? { get } */
  readonly artistURL?: string;
  /** var audioVariants: [AudioVariant]? { get } */
  readonly audioVariants?: Array<AudioVariant>;
  /** var contentRating: ContentRating? { get } */
  readonly contentRating?: ContentRating;
  /** var copyright: String? { get } */
  readonly copyright?: string;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var genreNames: [String] { get } */
  readonly genreNames: Array<string>;
  /** var isAppleDigitalMaster: Bool? { get } */
  readonly isAppleDigitalMaster?: boolean;
  /** var isCompilation: Bool? { get } */
  readonly isCompilation?: boolean;
  /** var isComplete: Bool? { get } */
  readonly isComplete?: boolean;
  /** var isSingle: Bool? { get } */
  readonly isSingle?: boolean;
  /** var lastPlayedDate: Date? { get } */
  readonly lastPlayedDate?: Date;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var recordLabelName: String? { get } */
  readonly recordLabelName?: string;
  /** var releaseDate: Date? { get } */
  readonly releaseDate?: Date;
  /** var title: String { get } */
  readonly title: string;
  /** var trackCount: Int { get } */
  readonly trackCount: number;
  /** var upc: String? { get } */
  readonly upc?: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var artists: MusicItemCollection<Artist>? { get } */
  readonly artists?: MusicItemCollection_Artist;
  /** var appearsOn: MusicItemCollection<Playlist>? { get } */
  readonly appearsOn?: MusicItemCollection_Playlist;
  /** var otherVersions: MusicItemCollection<Album>? { get } */
  readonly otherVersions?: MusicItemCollection_Album;
  /** var relatedAlbums: MusicItemCollection<Album>? { get } */
  readonly relatedAlbums?: MusicItemCollection_Album;
  /** var genres: MusicItemCollection<Genre>? { get } */
  readonly genres?: MusicItemCollection_Genre;
  /** var tracks: MusicItemCollection<Track>? { get } */
  readonly tracks?: MusicItemCollection_Track;
  /** var recordLabels: MusicItemCollection<RecordLabel>? { get } */
  readonly recordLabels?: MusicItemCollection_RecordLabel;
  /** var relatedVideos: MusicItemCollection<MusicVideo>? { get } */
  readonly relatedVideos?: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<Album>]) async throws -> Album */
  with(properties: Array<PartialMusicAsyncProperty_Album>): Promise<Album>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Album>], preferredSource: MusicPropertySource) async throws -> Album */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_Album>,
    preferredSource: MusicPropertySource,
  ): Promise<Album>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Album. */
export interface Album_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Album;
}
