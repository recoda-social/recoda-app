// The music item types refer to one another, so they share this file:
// separate files would form a require cycle, which Metro warns about.
import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork, wrapEditorialNotes, wrapPreviewAssets } from "./MusicItem.ts";
import type {
  AudioVariant,
  ContentRating,
  EditorialNotes,
  MusicItemID,
  MusicPropertySource,
  PreviewAsset,
  Artwork,
} from "./MusicItem.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import { callThrowing, DECODE, ENCODE, literal, NATIVE, staticMembers } from "./native.ts";
import type {
  Album as AlbumSpec,
  Album_Static,
  PartialMusicAsyncProperty_Album,
} from "./specs/Album.nitro.ts";
import type {
  Artist as ArtistSpec,
  Artist_Static,
  PartialMusicAsyncProperty_Artist,
} from "./specs/Artist.nitro.ts";
import type {
  PartialMusicAsyncProperty_Playlist,
  Playlist as PlaylistSpec,
  Playlist_Kind,
  Playlist_Static,
  Playlist_Entry as Playlist_EntrySpec,
  Playlist_Entry_Static,
  Playlist_Entry_Item as Playlist_Entry_ItemSpec,
  Playlist_Entry_Item_Static,
} from "./specs/Playlist.nitro.ts";
import type {
  PartialMusicAsyncProperty_Song,
  Song as SongSpec,
  Song_Static,
} from "./specs/Song.nitro.ts";
import type { Genre as GenreSpec, Genre_Static } from "./specs/Genre.nitro.ts";
import type { Station as StationSpec, Station_Static } from "./specs/Station.nitro.ts";
import type {
  MusicVideo as MusicVideoSpec,
  MusicVideo_Static,
  PartialMusicAsyncProperty_MusicVideo,
} from "./specs/MusicVideo.nitro.ts";
import type {
  RecordLabel as RecordLabelSpec,
  RecordLabel_Static,
  PartialMusicAsyncProperty_RecordLabel,
} from "./specs/RecordLabel.nitro.ts";
import type {
  Curator as CuratorSpec,
  Curator_Static,
  PartialMusicAsyncProperty_Curator as PartialMusicAsyncProperty_CuratorSpec,
  PartialMusicAsyncProperty_Curator_Static,
  Curator_Kind,
} from "./specs/Curator.nitro.ts";
import type {
  RadioShow as RadioShowSpec,
  RadioShow_Static,
  PartialMusicAsyncProperty_RadioShow as PartialMusicAsyncProperty_RadioShowSpec,
  PartialMusicAsyncProperty_RadioShow_Static,
} from "./specs/RadioShow.nitro.ts";
import type { Track as TrackSpec, Track_Static } from "./specs/Track.nitro.ts";
import type {
  PlayParameters as PlayParametersSpec,
  PlayParameters_Static,
} from "./specs/PlayParameters.nitro.ts";

export type { Playlist_Kind } from "./specs/Playlist.nitro.ts";
export type { Curator_Kind } from "./specs/Curator.nitro.ts";

type PartialMusicAsyncProperties = {
  Song: PartialMusicAsyncProperty_Song;
  Album: PartialMusicAsyncProperty_Album;
  Artist: PartialMusicAsyncProperty_Artist;
  Playlist: PartialMusicAsyncProperty_Playlist;
  MusicVideo: PartialMusicAsyncProperty_MusicVideo;
  RecordLabel: PartialMusicAsyncProperty_RecordLabel;
  Curator: "playlists";
  RadioShow: "playlists";
  Genre: never;
  Station: never;
};

/**
 * class PartialMusicAsyncProperty<Root>: the names of the properties `with(_:)` loads for Root.
 * @availability iOS 15.0+
 */
export type PartialMusicAsyncProperty<
  Root extends { readonly $type: keyof PartialMusicAsyncProperties },
> = PartialMusicAsyncProperties[Root["$type"]];

const songStatics = staticMembers<Song_Static>("Song_Static");
const albumStatics = staticMembers<Album_Static>("Album_Static");
const artistStatics = staticMembers<Artist_Static>("Artist_Static");
const playlistStatics = staticMembers<Playlist_Static>("Playlist_Static");
const genreStatics = staticMembers<Genre_Static>("Genre_Static");
const stationStatics = staticMembers<Station_Static>("Station_Static");
const musicVideoStatics = staticMembers<MusicVideo_Static>("MusicVideo_Static");
const recordLabelStatics = staticMembers<RecordLabel_Static>("RecordLabel_Static");
const curatorStatics = staticMembers<Curator_Static>("Curator_Static");
const radioShowStatics = staticMembers<RadioShow_Static>("RadioShow_Static");
const trackStatics = staticMembers<Track_Static>("Track_Static");
const playlist_EntryStatics = staticMembers<Playlist_Entry_Static>("Playlist_Entry_Static");
const playlist_Entry_ItemStatics = staticMembers<Playlist_Entry_Item_Static>(
  "Playlist_Entry_Item_Static",
);
const playParametersStatics = staticMembers<PlayParameters_Static>("PlayParameters_Static");
const partialMusicAsyncProperty_CuratorStatics =
  staticMembers<PartialMusicAsyncProperty_Curator_Static>(
    "PartialMusicAsyncProperty_Curator_Static",
  );
const partialMusicAsyncProperty_RadioShowStatics =
  staticMembers<PartialMusicAsyncProperty_RadioShow_Static>(
    "PartialMusicAsyncProperty_RadioShow_Static",
  );

function wrapOptional<Native, Item>(
  native: Native | undefined,
  wrap: (native: Native) => Item,
): Item | undefined {
  return native === undefined ? undefined : wrap(native);
}

/**
 * struct Song
 * @availability iOS 15.0+
 */
export class Song {
  static readonly $type = "Song";
  readonly $type = "Song";
  readonly [NATIVE]: SongSpec;

  /** Wraps a native Song. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: SongSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var albumTitle: String? { get } */
  get albumTitle(): string | undefined {
    return this[NATIVE].albumTitle;
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var attribution: String? { get } */
  get attribution(): string | undefined {
    return this[NATIVE].attribution;
  }

  /** var audioVariants: [AudioVariant]? { get } */
  get audioVariants(): Array<AudioVariant> | undefined {
    return this[NATIVE].audioVariants;
  }

  /** var composerName: String? { get } */
  get composerName(): string | undefined {
    return this[NATIVE].composerName;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var discNumber: Int? { get } */
  get discNumber(): number | undefined {
    return this[NATIVE].discNumber;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var endTime: TimeInterval? { get } */
  get endTime(): number | undefined {
    return this[NATIVE].endTime;
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var hasLyrics: Bool { get } */
  get hasLyrics(): boolean {
    return this[NATIVE].hasLyrics;
  }

  /** var isAppleDigitalMaster: Bool? { get } */
  get isAppleDigitalMaster(): boolean | undefined {
    return this[NATIVE].isAppleDigitalMaster;
  }

  /** var isrc: String? { get } */
  get isrc(): string | undefined {
    return this[NATIVE].isrc;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var movementCount: Int? { get } */
  get movementCount(): number | undefined {
    return this[NATIVE].movementCount;
  }

  /** var movementName: String? { get } */
  get movementName(): string | undefined {
    return this[NATIVE].movementName;
  }

  /** var movementNumber: Int? { get } */
  get movementNumber(): number | undefined {
    return this[NATIVE].movementNumber;
  }

  /** var playCount: Int? { get } */
  get playCount(): number | undefined {
    return this[NATIVE].playCount;
  }

  /** var previewAssets: [PreviewAsset]? { get } */
  get previewAssets(): Array<PreviewAsset> | undefined {
    return wrapPreviewAssets(this[NATIVE].previewAssets);
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /** var startTime: TimeInterval? { get } */
  get startTime(): number | undefined {
    return this[NATIVE].startTime;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var trackNumber: Int? { get } */
  get trackNumber(): number | undefined {
    return this[NATIVE].trackNumber;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var workName: String? { get } */
  get workName(): string | undefined {
    return this[NATIVE].workName;
  }

  /** var albums: MusicItemCollection<Album>? { get } */
  get albums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].albums, (native) => new Album(native));
  }

  /** var artists: MusicItemCollection<Artist>? { get } */
  get artists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].artists, (native) => new Artist(native));
  }

  /** var composers: MusicItemCollection<Artist>? { get } */
  get composers(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].composers, (native) => new Artist(native));
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var genres: MusicItemCollection<Genre>? { get } */
  get genres(): MusicItemCollection<Genre> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].genres, (native) => new Genre(native));
  }

  /** var station: Station? { get } */
  get station(): Station | undefined {
    return wrapOptional(this[NATIVE].station, (native) => new Station(native));
  }

  /** var musicVideos: MusicItemCollection<MusicVideo>? { get } */
  get musicVideos(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].musicVideos,
      (native) => new MusicVideo(native),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<Song>]) async throws -> Song */
  with(properties: ReadonlyArray<PartialMusicAsyncProperty<Song>>): Promise<Song | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Song>], preferredSource: MusicPropertySource) async throws -> Song */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Song>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<Song | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Song>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<Song | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE].with([...properties]).then((native) => new Song(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new Song(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Song | MusicKitError | MusicKitUnavailableError {
    const members = songStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Song(members.initFrom(json)));
  }
}

/**
 * struct Album
 * @availability iOS 15.0+
 */
export class Album {
  static readonly $type = "Album";
  readonly $type = "Album";
  readonly [NATIVE]: AlbumSpec;

  /** Wraps a native Album. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: AlbumSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var audioVariants: [AudioVariant]? { get } */
  get audioVariants(): Array<AudioVariant> | undefined {
    return this[NATIVE].audioVariants;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var copyright: String? { get } */
  get copyright(): string | undefined {
    return this[NATIVE].copyright;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var isAppleDigitalMaster: Bool? { get } */
  get isAppleDigitalMaster(): boolean | undefined {
    return this[NATIVE].isAppleDigitalMaster;
  }

  /** var isCompilation: Bool? { get } */
  get isCompilation(): boolean | undefined {
    return this[NATIVE].isCompilation;
  }

  /** var isComplete: Bool? { get } */
  get isComplete(): boolean | undefined {
    return this[NATIVE].isComplete;
  }

  /** var isSingle: Bool? { get } */
  get isSingle(): boolean | undefined {
    return this[NATIVE].isSingle;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var recordLabelName: String? { get } */
  get recordLabelName(): string | undefined {
    return this[NATIVE].recordLabelName;
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var trackCount: Int { get } */
  get trackCount(): number {
    return this[NATIVE].trackCount;
  }

  /** var upc: String? { get } */
  get upc(): string | undefined {
    return this[NATIVE].upc;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var artists: MusicItemCollection<Artist>? { get } */
  get artists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].artists, (native) => new Artist(native));
  }

  /** var appearsOn: MusicItemCollection<Playlist>? { get } */
  get appearsOn(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].appearsOn, (native) => new Playlist(native));
  }

  /** var otherVersions: MusicItemCollection<Album>? { get } */
  get otherVersions(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].otherVersions,
      (native) => new Album(native),
    );
  }

  /** var relatedAlbums: MusicItemCollection<Album>? { get } */
  get relatedAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].relatedAlbums,
      (native) => new Album(native),
    );
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var genres: MusicItemCollection<Genre>? { get } */
  get genres(): MusicItemCollection<Genre> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].genres, (native) => new Genre(native));
  }

  /** var tracks: MusicItemCollection<Track>? { get } */
  get tracks(): MusicItemCollection<Track> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].tracks, wrapTrack);
  }

  /** var recordLabels: MusicItemCollection<RecordLabel>? { get } */
  get recordLabels(): MusicItemCollection<RecordLabel> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].recordLabels,
      (native) => new RecordLabel(native),
    );
  }

  /** var relatedVideos: MusicItemCollection<MusicVideo>? { get } */
  get relatedVideos(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].relatedVideos,
      (native) => new MusicVideo(native),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<Album>]) async throws -> Album */
  with(properties: ReadonlyArray<PartialMusicAsyncProperty<Album>>): Promise<Album | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Album>], preferredSource: MusicPropertySource) async throws -> Album */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Album>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<Album | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Album>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<Album | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE]
        .with([...properties])
        .then((native) => new Album(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new Album(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Album | MusicKitError | MusicKitUnavailableError {
    const members = albumStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Album(members.initFrom(json)));
  }
}

/**
 * struct Artist
 * @availability iOS 15.0+
 */
export class Artist {
  static readonly $type = "Artist";
  readonly $type = "Artist";
  readonly [NATIVE]: ArtistSpec;

  /** Wraps a native Artist. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: ArtistSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var genreNames: [String]? { get } */
  get genreNames(): Array<string> | undefined {
    return this[NATIVE].genreNames;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var albums: MusicItemCollection<Album>? { get } */
  get albums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].albums, (native) => new Album(native));
  }

  /** var playlists: MusicItemCollection<Playlist>? { get } */
  get playlists(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** var appearsOnAlbums: MusicItemCollection<Album>? { get } */
  get appearsOnAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].appearsOnAlbums,
      (native) => new Album(native),
    );
  }

  /** var compilationAlbums: MusicItemCollection<Album>? { get } */
  get compilationAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].compilationAlbums,
      (native) => new Album(native),
    );
  }

  /** var featuredAlbums: MusicItemCollection<Album>? { get } */
  get featuredAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].featuredAlbums,
      (native) => new Album(native),
    );
  }

  /** var featuredPlaylists: MusicItemCollection<Playlist>? { get } */
  get featuredPlaylists(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].featuredPlaylists,
      (native) => new Playlist(native),
    );
  }

  /** var fullAlbums: MusicItemCollection<Album>? { get } */
  get fullAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].fullAlbums, (native) => new Album(native));
  }

  /** var latestRelease: Album? { get } */
  get latestRelease(): Album | undefined {
    return wrapOptional(this[NATIVE].latestRelease, (native) => new Album(native));
  }

  /** var liveAlbums: MusicItemCollection<Album>? { get } */
  get liveAlbums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].liveAlbums, (native) => new Album(native));
  }

  /** var similarArtists: MusicItemCollection<Artist>? { get } */
  get similarArtists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].similarArtists,
      (native) => new Artist(native),
    );
  }

  /** var singles: MusicItemCollection<Album>? { get } */
  get singles(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].singles, (native) => new Album(native));
  }

  /** var topSongs: MusicItemCollection<Song>? { get } */
  get topSongs(): MusicItemCollection<Song> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].topSongs, (native) => new Song(native));
  }

  /** var genres: MusicItemCollection<Genre>? { get } */
  get genres(): MusicItemCollection<Genre> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].genres, (native) => new Genre(native));
  }

  /** var musicVideos: MusicItemCollection<MusicVideo>? { get } */
  get musicVideos(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].musicVideos,
      (native) => new MusicVideo(native),
    );
  }

  /** var station: Station? { get } */
  get station(): Station | undefined {
    return wrapOptional(this[NATIVE].station, (native) => new Station(native));
  }

  /** var topMusicVideos: MusicItemCollection<MusicVideo>? { get } */
  get topMusicVideos(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].topMusicVideos,
      (native) => new MusicVideo(native),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<Artist>]) async throws -> Artist */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Artist>>,
  ): Promise<Artist | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Artist>], preferredSource: MusicPropertySource) async throws -> Artist */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Artist>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<Artist | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Artist>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<Artist | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE]
        .with([...properties])
        .then((native) => new Artist(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new Artist(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Artist | MusicKitError | MusicKitUnavailableError {
    const members = artistStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Artist(members.initFrom(json)));
  }
}

/**
 * struct Playlist
 * @availability iOS 15.0+
 */
export class Playlist {
  static readonly $type = "Playlist";
  readonly $type = "Playlist";
  readonly [NATIVE]: PlaylistSpec;

  /** Wraps a native Playlist. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: PlaylistSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var curatorName: String? { get } */
  get curatorName(): string | undefined {
    return this[NATIVE].curatorName;
  }

  /** var isChart: Bool? { get } */
  get isChart(): boolean | undefined {
    return this[NATIVE].isChart;
  }

  /** var kind: Playlist.Kind? { get } */
  get kind(): Playlist_Kind | undefined {
    return this[NATIVE].kind;
  }

  /** var lastModifiedDate: Date? { get } */
  get lastModifiedDate(): Date | undefined {
    return this[NATIVE].lastModifiedDate;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var shortDescription: String? { get } */
  get shortDescription(): string | undefined {
    return this[NATIVE].shortDescription;
  }

  /** var standardDescription: String? { get } */
  get standardDescription(): string | undefined {
    return this[NATIVE].standardDescription;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var featuredArtists: MusicItemCollection<Artist>? { get } */
  get featuredArtists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].featuredArtists,
      (native) => new Artist(native),
    );
  }

  /** var moreByCurator: MusicItemCollection<Playlist>? { get } */
  get moreByCurator(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].moreByCurator,
      (native) => new Playlist(native),
    );
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var curator: Curator? { get } */
  get curator(): Curator | undefined {
    return wrapOptional(this[NATIVE].curator, (native) => new Curator(native));
  }

  /** var entries: MusicItemCollection<Playlist.Entry>? { get } */
  get entries(): MusicItemCollection<Playlist_Entry> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].entries,
      (native) => new Playlist_Entry(native),
    );
  }

  /** var radioShow: RadioShow? { get } */
  get radioShow(): RadioShow | undefined {
    return wrapOptional(this[NATIVE].radioShow, (native) => new RadioShow(native));
  }

  /** var tracks: MusicItemCollection<Track>? { get } */
  get tracks(): MusicItemCollection<Track> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].tracks, wrapTrack);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<Playlist>]) async throws -> Playlist */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Playlist>>,
  ): Promise<Playlist | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Playlist>], preferredSource: MusicPropertySource) async throws -> Playlist */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Playlist>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<Playlist | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Playlist>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<Playlist | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE]
        .with([...properties])
        .then((native) => new Playlist(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new Playlist(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Playlist | MusicKitError | MusicKitUnavailableError {
    const members = playlistStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Playlist(members.initFrom(json)));
  }
}

/**
 * struct Genre
 * @availability iOS 15.0+
 */
export class Genre {
  static readonly $type = "Genre";
  readonly $type = "Genre";
  readonly [NATIVE]: GenreSpec;

  /** Wraps a native Genre. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: GenreSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var parent: Genre? { get } */
  get parent(): Genre | undefined {
    return wrapOptional(this[NATIVE].parent, (native) => new Genre(native));
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Genre | MusicKitError | MusicKitUnavailableError {
    const members = genreStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Genre(members.initFrom(json)));
  }
}

/**
 * struct Station
 * @availability iOS 15.0+
 */
export class Station {
  static readonly $type = "Station";
  readonly $type = "Station";
  readonly [NATIVE]: StationSpec;

  /** Wraps a native Station. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: StationSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var episodeNumber: Int? { get } */
  get episodeNumber(): number | undefined {
    return this[NATIVE].episodeNumber;
  }

  /** var isLive: Bool { get } */
  get isLive(): boolean {
    return this[NATIVE].isLive;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var stationProviderName: String? { get } */
  get stationProviderName(): string | undefined {
    return this[NATIVE].stationProviderName;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Station | MusicKitError | MusicKitUnavailableError {
    const members = stationStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Station(members.initFrom(json)));
  }
}

/**
 * struct MusicVideo
 * @availability iOS 15.0+
 */
export class MusicVideo {
  static readonly $type = "MusicVideo";
  readonly $type = "MusicVideo";
  readonly [NATIVE]: MusicVideoSpec;

  /** Wraps a native MusicVideo. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: MusicVideoSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var albumTitle: String? { get } */
  get albumTitle(): string | undefined {
    return this[NATIVE].albumTitle;
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /**
   * var endTime: TimeInterval? { get }
   * @availability iOS 26.4+ (undefined before)
   */
  get endTime(): number | undefined {
    return this[NATIVE].endTime;
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var has4K: Bool? { get } */
  get has4K(): boolean | undefined {
    return this[NATIVE].has4K;
  }

  /** var hasHDR: Bool? { get } */
  get hasHDR(): boolean | undefined {
    return this[NATIVE].hasHDR;
  }

  /** var isPreview: Bool { get } */
  get isPreview(): boolean {
    return this[NATIVE].isPreview;
  }

  /** var isrc: String? { get } */
  get isrc(): string | undefined {
    return this[NATIVE].isrc;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var playCount: Int? { get } */
  get playCount(): number | undefined {
    return this[NATIVE].playCount;
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var previewAssets: [PreviewAsset]? { get } */
  get previewAssets(): Array<PreviewAsset> | undefined {
    return wrapPreviewAssets(this[NATIVE].previewAssets);
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /**
   * var startTime: TimeInterval? { get }
   * @availability iOS 26.4+ (undefined before)
   */
  get startTime(): number | undefined {
    return this[NATIVE].startTime;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var trackNumber: Int? { get } */
  get trackNumber(): number | undefined {
    return this[NATIVE].trackNumber;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var workName: String? { get } */
  get workName(): string | undefined {
    return this[NATIVE].workName;
  }

  /** var albums: MusicItemCollection<Album>? { get } */
  get albums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].albums, (native) => new Album(native));
  }

  /** var artists: MusicItemCollection<Artist>? { get } */
  get artists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].artists, (native) => new Artist(native));
  }

  /** var genres: MusicItemCollection<Genre>? { get } */
  get genres(): MusicItemCollection<Genre> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].genres, (native) => new Genre(native));
  }

  /** var songs: MusicItemCollection<Song>? { get } */
  get songs(): MusicItemCollection<Song> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].songs, (native) => new Song(native));
  }

  /** var moreByArtist: MusicItemCollection<MusicVideo>? { get } */
  get moreByArtist(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].moreByArtist,
      (native) => new MusicVideo(native),
    );
  }

  /** var moreInGenre: MusicItemCollection<MusicVideo>? { get } */
  get moreInGenre(): MusicItemCollection<MusicVideo> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].moreInGenre,
      (native) => new MusicVideo(native),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<MusicVideo>]) async throws -> MusicVideo */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<MusicVideo>>,
  ): Promise<MusicVideo | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<MusicVideo>], preferredSource: MusicPropertySource) async throws -> MusicVideo */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<MusicVideo>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<MusicVideo | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<MusicVideo>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<MusicVideo | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE]
        .with([...properties])
        .then((native) => new MusicVideo(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new MusicVideo(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): MusicVideo | MusicKitError | MusicKitUnavailableError {
    const members = musicVideoStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new MusicVideo(members.initFrom(json)));
  }
}

/**
 * struct RecordLabel
 * @availability iOS 15.0+
 */
export class RecordLabel {
  static readonly $type = "RecordLabel";
  readonly $type = "RecordLabel";
  readonly [NATIVE]: RecordLabelSpec;

  /** Wraps a native RecordLabel. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: RecordLabelSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var shortDescription: String? { get } */
  get shortDescription(): string | undefined {
    return this[NATIVE].shortDescription;
  }

  /** var standardDescription: String? { get } */
  get standardDescription(): string | undefined {
    return this[NATIVE].standardDescription;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var latestReleases: MusicItemCollection<Album>? { get } */
  get latestReleases(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(
      this[NATIVE].latestReleases,
      (native) => new Album(native),
    );
  }

  /** var topReleases: MusicItemCollection<Album>? { get } */
  get topReleases(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].topReleases, (native) => new Album(native));
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<RecordLabel>]) async throws -> RecordLabel */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RecordLabel>>,
  ): Promise<RecordLabel | MusicKitError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<RecordLabel>], preferredSource: MusicPropertySource) async throws -> RecordLabel */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RecordLabel>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<RecordLabel | MusicKitError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RecordLabel>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<RecordLabel | MusicKitError> {
    if (arguments_ === undefined) {
      return this[NATIVE]
        .with([...properties])
        .then((native) => new RecordLabel(native), toMusicKitError);
    }
    const preferredSource = arguments_.preferredSource;
    return this[NATIVE]
      .withPreferredSource([...properties], preferredSource)
      .then((native) => new RecordLabel(native), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): RecordLabel | MusicKitError | MusicKitUnavailableError {
    const members = recordLabelStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new RecordLabel(members.initFrom(json)));
  }
}

/**
 * struct Curator
 * @availability iOS 15.4+
 */
export class Curator {
  static readonly $type = "Curator";
  readonly $type = "Curator";
  readonly [NATIVE]: CuratorSpec;

  /** Wraps a native Curator. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: CuratorSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var kind: Curator.Kind { get } */
  get kind(): Curator_Kind | undefined {
    return this[NATIVE].kind;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var playlists: MusicItemCollection<Playlist>? { get } */
  get playlists(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<Curator>]) async throws -> Curator */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Curator>>,
  ): Promise<Curator | MusicKitError | MusicKitUnavailableError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<Curator>], preferredSource: MusicPropertySource) async throws -> Curator */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Curator>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<Curator | MusicKitError | MusicKitUnavailableError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<Curator>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<Curator | MusicKitError | MusicKitUnavailableError> {
    const native = toNativeProperties_Curator(properties);
    if (native instanceof MusicKitUnavailableError) {
      return Promise.resolve(native);
    }
    const loaded =
      arguments_ === undefined
        ? this[NATIVE].with(native)
        : this[NATIVE].withPreferredSource(native, arguments_.preferredSource);
    return loaded.then((item) => new Curator(item), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Curator | MusicKitError | MusicKitUnavailableError {
    const members = curatorStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Curator(members.initFrom(json)));
  }
}

/** The native objects for property names (MusicCatalog.ts uses this too). */
export function toNativeProperties_Curator(
  properties: ReadonlyArray<PartialMusicAsyncProperty<Curator>>,
): Array<PartialMusicAsyncProperty_CuratorSpec> | MusicKitUnavailableError {
  const members = partialMusicAsyncProperty_CuratorStatics();
  if (members instanceof MusicKitUnavailableError) {
    return members;
  }
  return properties.map((property) => members[property]);
}

/**
 * struct RadioShow
 * @availability iOS 15.4+
 */
export class RadioShow {
  static readonly $type = "RadioShow";
  readonly $type = "RadioShow";
  readonly [NATIVE]: RadioShowSpec;

  /** Wraps a native RadioShow. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: RadioShowSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var hostName: String? { get } */
  get hostName(): string | undefined {
    return this[NATIVE].hostName;
  }

  /** var name: String { get } */
  get name(): string {
    return this[NATIVE].name_;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var playlists: MusicItemCollection<Playlist>? { get } */
  get playlists(): MusicItemCollection<Playlist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func with(_ properties: [PartialMusicAsyncProperty<RadioShow>]) async throws -> RadioShow */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RadioShow>>,
  ): Promise<RadioShow | MusicKitError | MusicKitUnavailableError>;
  /** func with(_ properties: [PartialMusicAsyncProperty<RadioShow>], preferredSource: MusicPropertySource) async throws -> RadioShow */
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RadioShow>>,
    arguments_: { preferredSource: MusicPropertySource },
  ): Promise<RadioShow | MusicKitError | MusicKitUnavailableError>;
  with(
    properties: ReadonlyArray<PartialMusicAsyncProperty<RadioShow>>,
    arguments_?: { preferredSource: MusicPropertySource },
  ): Promise<RadioShow | MusicKitError | MusicKitUnavailableError> {
    const native = toNativeProperties_RadioShow(properties);
    if (native instanceof MusicKitUnavailableError) {
      return Promise.resolve(native);
    }
    const loaded =
      arguments_ === undefined
        ? this[NATIVE].with(native)
        : this[NATIVE].withPreferredSource(native, arguments_.preferredSource);
    return loaded.then((item) => new RadioShow(item), toMusicKitError);
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): RadioShow | MusicKitError | MusicKitUnavailableError {
    const members = radioShowStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new RadioShow(members.initFrom(json)));
  }
}

/** The native objects for property names (MusicCatalog.ts uses this too). */
export function toNativeProperties_RadioShow(
  properties: ReadonlyArray<PartialMusicAsyncProperty<RadioShow>>,
): Array<PartialMusicAsyncProperty_RadioShowSpec> | MusicKitUnavailableError {
  const members = partialMusicAsyncProperty_RadioShowStatics();
  if (members instanceof MusicKitUnavailableError) {
    return members;
  }
  return properties.map((property) => members[property]);
}

/** The members every case of enum Track has. */
class TrackMembers {
  static readonly $type = "Track";
  readonly $type = "Track";
  readonly [NATIVE]: TrackSpec;

  constructor(native: TrackSpec) {
    this[NATIVE] = native;
  }

  /** var id: MusicItemID { get } */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var albumTitle: String? { get } */
  get albumTitle(): string | undefined {
    return this[NATIVE].albumTitle;
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var discNumber: Int? { get } */
  get discNumber(): number | undefined {
    return this[NATIVE].discNumber;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /**
   * var endTime: TimeInterval? { get }
   * @availability iOS 26.4+ (undefined before)
   */
  get endTime(): number | undefined {
    return this[NATIVE].endTime;
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var isrc: String? { get } */
  get isrc(): string | undefined {
    return this[NATIVE].isrc;
  }

  /** var playCount: Int? { get } */
  get playCount(): number | undefined {
    return this[NATIVE].playCount;
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var previewAssets: [PreviewAsset]? { get } */
  get previewAssets(): Array<PreviewAsset> | undefined {
    return wrapPreviewAssets(this[NATIVE].previewAssets);
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /**
   * var startTime: TimeInterval? { get }
   * @availability iOS 26.4+ (undefined before)
   */
  get startTime(): number | undefined {
    return this[NATIVE].startTime;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var trackNumber: Int? { get } */
  get trackNumber(): number | undefined {
    return this[NATIVE].trackNumber;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var workName: String? { get } */
  get workName(): string | undefined {
    return this[NATIVE].workName;
  }

  /** var albums: MusicItemCollection<Album>? { get } */
  get albums(): MusicItemCollection<Album> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].albums, (native) => new Album(native));
  }

  /** var artists: MusicItemCollection<Artist>? { get } */
  get artists(): MusicItemCollection<Artist> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].artists, (native) => new Artist(native));
  }

  /** var genres: MusicItemCollection<Genre>? { get } */
  get genres(): MusicItemCollection<Genre> | undefined {
    return MusicItemCollection.ofOptional(this[NATIVE].genres, (native) => new Genre(native));
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }
}

/** case song of enum Track. */
type Track_song = { readonly type: "song"; readonly song: Song };

/** case musicVideo of enum Track. */
type Track_musicVideo = { readonly type: "musicVideo"; readonly musicVideo: MusicVideo };

/** case unknown of enum Track (Swift's `@unknown default`). */
type Track_unknown = { readonly type: "unknown" };

/**
 * enum Track: `type` is the case, and the property named after it holds the associated value.
 * "unknown" is Swift's `@unknown default`.
 * @availability iOS 15.0+
 */
export type Track = TrackMembers & (Track_song | Track_musicVideo | Track_unknown);

/** The static members of enum Track. */
export const Track = {
  $type: literal("Track"),

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  [DECODE](json: string): Track | MusicKitError | MusicKitUnavailableError {
    const members = trackStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => wrapTrack(members.initFrom(json)));
  },
};

/** Wraps a native Track (MusicPlayer.ts uses this too). */
export function wrapTrack(native: TrackSpec): Track {
  const members = new TrackMembers(native);
  switch (native.case_) {
    case "song": {
      const value = native.song;
      if (value === undefined) {
        break;
      }
      const tag: Track_song = {
        type: "song",
        song: new Song(value),
      };
      return Object.assign(members, tag);
    }
    case "musicVideo": {
      const value = native.musicVideo;
      if (value === undefined) {
        break;
      }
      const tag: Track_musicVideo = {
        type: "musicVideo",
        musicVideo: new MusicVideo(value),
      };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: Track_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

/**
 * struct Playlist.Entry
 * @availability iOS 16.0+
 */
export class Playlist_Entry {
  static readonly $type = "Playlist_Entry";
  readonly $type = "Playlist_Entry";
  readonly [NATIVE]: Playlist_EntrySpec;

  /** Wraps a native Playlist.Entry. Get items from MusicKit requests or `JSONDecoder` instead of calling this. */
  constructor(native: Playlist_EntrySpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var albumTitle: String? { get } */
  get albumTitle(): string | undefined {
    return this[NATIVE].albumTitle;
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var playCount: Int? { get } */
  get playCount(): number | undefined {
    return this[NATIVE].playCount;
  }

  /** var isrc: String? { get } */
  get isrc(): string | undefined {
    return this[NATIVE].isrc;
  }

  /** var item: Playlist.Entry.Item? { get } */
  get item(): Playlist_Entry_Item | undefined {
    return wrapOptional(this[NATIVE].item, wrapPlaylist_Entry_Item);
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var position: Int { get } */
  get position(): number {
    return this[NATIVE].position;
  }

  /** var previewAssets: [PreviewAsset]? { get } */
  get previewAssets(): Array<PreviewAsset> | undefined {
    return wrapPreviewAssets(this[NATIVE].previewAssets);
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): Playlist_Entry | MusicKitError | MusicKitUnavailableError {
    const members = playlist_EntryStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new Playlist_Entry(members.initFrom(json)));
  }
}

/** The members every case of enum Playlist.Entry.Item has. */
class Playlist_Entry_ItemMembers {
  static readonly $type = "Playlist_Entry_Item";
  readonly $type = "Playlist_Entry_Item";
  readonly [NATIVE]: Playlist_Entry_ItemSpec;

  constructor(native: Playlist_Entry_ItemSpec) {
    this[NATIVE] = native;
  }

  /** var id: MusicItemID { get } */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var albumTitle: String? { get } */
  get albumTitle(): string | undefined {
    return this[NATIVE].albumTitle;
  }

  /** var artistName: String { get } */
  get artistName(): string {
    return this[NATIVE].artistName;
  }

  /** var artistURL: URL? { get } */
  get artistURL(): string | undefined {
    return this[NATIVE].artistURL;
  }

  /** var contentRating: ContentRating? { get } */
  get contentRating(): ContentRating | undefined {
    return this[NATIVE].contentRating;
  }

  /** var duration: TimeInterval? { get } */
  get duration(): number | undefined {
    return this[NATIVE].duration;
  }

  /** var editorialNotes: EditorialNotes? { get } */
  get editorialNotes(): EditorialNotes | undefined {
    return wrapEditorialNotes(this[NATIVE].editorialNotes);
  }

  /** var genreNames: [String] { get } */
  get genreNames(): Array<string> {
    return this[NATIVE].genreNames;
  }

  /** var lastPlayedDate: Date? { get } */
  get lastPlayedDate(): Date | undefined {
    return this[NATIVE].lastPlayedDate;
  }

  /** var libraryAddedDate: Date? { get } */
  get libraryAddedDate(): Date | undefined {
    return this[NATIVE].libraryAddedDate;
  }

  /** var isrc: String? { get } */
  get isrc(): string | undefined {
    return this[NATIVE].isrc;
  }

  /** var playCount: Int? { get } */
  get playCount(): number | undefined {
    return this[NATIVE].playCount;
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    return wrapOptional(this[NATIVE].playParameters, (native) => new PlayParameters(native));
  }

  /** var previewAssets: [PreviewAsset]? { get } */
  get previewAssets(): Array<PreviewAsset> | undefined {
    return wrapPreviewAssets(this[NATIVE].previewAssets);
  }

  /** var releaseDate: Date? { get } */
  get releaseDate(): Date | undefined {
    return this[NATIVE].releaseDate;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var url: URL? { get } */
  get url(): string | undefined {
    return this[NATIVE].url;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }
}

/** case musicVideo of enum Playlist.Entry.Item. */
type Playlist_Entry_Item_musicVideo = {
  readonly type: "musicVideo";
  readonly musicVideo: MusicVideo;
};

/** case song of enum Playlist.Entry.Item. */
type Playlist_Entry_Item_song = { readonly type: "song"; readonly song: Song };

/** case unknown of enum Playlist.Entry.Item (Swift's `@unknown default`). */
type Playlist_Entry_Item_unknown = { readonly type: "unknown" };

/**
 * enum Playlist.Entry.Item: `type` is the case, and the property named after it holds the associated value.
 * "unknown" is Swift's `@unknown default`.
 * @availability iOS 16.0+
 */
export type Playlist_Entry_Item = Playlist_Entry_ItemMembers &
  (Playlist_Entry_Item_musicVideo | Playlist_Entry_Item_song | Playlist_Entry_Item_unknown);

/** The static members of enum Playlist.Entry.Item. */
export const Playlist_Entry_Item = {
  $type: literal("Playlist_Entry_Item"),

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  [DECODE](json: string): Playlist_Entry_Item | MusicKitError | MusicKitUnavailableError {
    const members = playlist_Entry_ItemStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => wrapPlaylist_Entry_Item(members.initFrom(json)));
  },
};

/** Wraps a native Playlist.Entry.Item (MusicPlayer.ts uses this too). */
export function wrapPlaylist_Entry_Item(native: Playlist_Entry_ItemSpec): Playlist_Entry_Item {
  const members = new Playlist_Entry_ItemMembers(native);
  switch (native.case_) {
    case "musicVideo": {
      const value = native.musicVideo;
      if (value === undefined) {
        break;
      }
      const tag: Playlist_Entry_Item_musicVideo = {
        type: "musicVideo",
        musicVideo: new MusicVideo(value),
      };
      return Object.assign(members, tag);
    }
    case "song": {
      const value = native.song;
      if (value === undefined) {
        break;
      }
      const tag: Playlist_Entry_Item_song = {
        type: "song",
        song: new Song(value),
      };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: Playlist_Entry_Item_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

/**
 * struct PlayParameters: opaque, read only through Codable
 * @availability iOS 15.0+
 */
export class PlayParameters {
  static readonly $type = "PlayParameters";
  readonly $type = "PlayParameters";
  readonly [NATIVE]: PlayParametersSpec;

  /** Wraps native PlayParameters. Read them from an item instead of calling this. */
  constructor(native: PlayParametersSpec) {
    this[NATIVE] = native;
  }

  /** func encode(to encoder: any Encoder) throws: what `JSONEncoder.encode` calls. */
  [ENCODE](): string | MusicKitError {
    const native = this[NATIVE];
    return callThrowing(() => native.encodeTo());
  }

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  static [DECODE](json: string): PlayParameters | MusicKitError | MusicKitUnavailableError {
    const members = playParametersStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new PlayParameters(members.initFrom(json)));
  }
}
