import type { HybridObject } from "react-native-nitro-modules";
import type { Station } from "./Station.nitro.ts";
import type { Album } from "./Album.nitro.ts";
import type {
  MusicItemCollection_Album,
  MusicItemCollection_Artist,
  MusicItemCollection_Genre,
  MusicItemCollection_MusicVideo,
  MusicItemCollection_Playlist,
  MusicItemCollection_Song,
} from "./MusicItemCollection.nitro.ts";
import type { Artwork, EditorialNotes, MusicPropertySource } from "./MusicItem.nitro.ts";

/** The properties of PartialMusicProperty where Root == Artist that `with(_:)` loads. */
export type PartialMusicAsyncProperty_Artist =
  | "albums"
  | "genres"
  | "musicVideos"
  | "playlists"
  | "station"
  | "appearsOnAlbums"
  | "compilationAlbums"
  | "featuredAlbums"
  | "featuredPlaylists"
  | "fullAlbums"
  | "latestRelease"
  | "liveAlbums"
  | "similarArtists"
  | "singles"
  | "topMusicVideos"
  | "topSongs";

/**
 * struct Artist
 * @availability iOS 15.0+
 */
export interface Artist extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var genreNames: [String]? { get } */
  readonly genreNames?: Array<string>;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var name: String { get } (named name_ here because HybridObject has a `name`; the facade exposes it as `name`) */
  readonly name_: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var albums: MusicItemCollection<Album>? { get } */
  readonly albums?: MusicItemCollection_Album;
  /** var playlists: MusicItemCollection<Playlist>? { get } */
  readonly playlists?: MusicItemCollection_Playlist;
  /** var appearsOnAlbums: MusicItemCollection<Album>? { get } */
  readonly appearsOnAlbums?: MusicItemCollection_Album;
  /** var compilationAlbums: MusicItemCollection<Album>? { get } */
  readonly compilationAlbums?: MusicItemCollection_Album;
  /** var featuredAlbums: MusicItemCollection<Album>? { get } */
  readonly featuredAlbums?: MusicItemCollection_Album;
  /** var featuredPlaylists: MusicItemCollection<Playlist>? { get } */
  readonly featuredPlaylists?: MusicItemCollection_Playlist;
  /** var fullAlbums: MusicItemCollection<Album>? { get } */
  readonly fullAlbums?: MusicItemCollection_Album;
  /** var latestRelease: Album? { get } */
  readonly latestRelease?: Album;
  /** var liveAlbums: MusicItemCollection<Album>? { get } */
  readonly liveAlbums?: MusicItemCollection_Album;
  /** var similarArtists: MusicItemCollection<Artist>? { get } */
  readonly similarArtists?: MusicItemCollection_Artist;
  /** var singles: MusicItemCollection<Album>? { get } */
  readonly singles?: MusicItemCollection_Album;
  /** var topSongs: MusicItemCollection<Song>? { get } */
  readonly topSongs?: MusicItemCollection_Song;
  /** var genres: MusicItemCollection<Genre>? { get } */
  readonly genres?: MusicItemCollection_Genre;
  /** var musicVideos: MusicItemCollection<MusicVideo>? { get } */
  readonly musicVideos?: MusicItemCollection_MusicVideo;
  /** var station: Station? { get } */
  readonly station?: Station;
  /** var topMusicVideos: MusicItemCollection<MusicVideo>? { get } */
  readonly topMusicVideos?: MusicItemCollection_MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func with(_ properties: [PartialMusicAsyncProperty<Artist>]) async throws -> Artist */
  with(properties: Array<PartialMusicAsyncProperty_Artist>): Promise<Artist>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Artist>], preferredSource: MusicPropertySource) async throws -> Artist */
  withPreferredSource(
    properties: Array<PartialMusicAsyncProperty_Artist>,
    preferredSource: MusicPropertySource,
  ): Promise<Artist>;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Artist. */
export interface Artist_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Artist;
}
