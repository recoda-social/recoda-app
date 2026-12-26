import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork } from "./MusicItem.ts";
import type { Artwork, MusicItemID } from "./MusicItem.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import type { NativeCollection } from "./MusicItemCollection.ts";
import {
  Song,
  Album,
  Artist,
  Playlist,
  Genre,
  Station,
  MusicVideo,
  RecordLabel,
  Curator,
  RadioShow,
  toNativeProperties_Curator,
  toNativeProperties_RadioShow,
} from "./MusicItems.ts";
import type { PartialMusicAsyncProperty } from "./MusicItems.ts";
import { callThrowing, NATIVE, staticMembers } from "./native.ts";
import type { PartialMusicAsyncProperty_Curator } from "./specs/Curator.nitro.ts";
import type {
  MusicCatalogResourceRequest_Static,
  MusicCatalogResourceRequestOption as MusicCatalogResourceRequestOptionSpec,
  MusicCatalogResourceRequestOption_Static,
  MusicCatalogSearchable_Type,
  MusicCatalogSearchRequest as MusicCatalogSearchRequestSpec,
  MusicCatalogSearchRequest_Static,
  MusicCatalogSearchResponse as MusicCatalogSearchResponseSpec,
  MusicCatalogSearchResponse_TopResult as TopResultSpec,
  MusicItemFilter_KeyPath,
} from "./specs/MusicCatalog.nitro.ts";
import type { PartialMusicAsyncProperty_RadioShow } from "./specs/RadioShow.nitro.ts";

const searchRequestStatics = staticMembers<MusicCatalogSearchRequest_Static>(
  "MusicCatalogSearchRequest_Static",
);
const resourceRequestStatics = staticMembers<MusicCatalogResourceRequest_Static>(
  "MusicCatalogResourceRequest_Static",
);
const resourceRequestOptionStatics = staticMembers<MusicCatalogResourceRequestOption_Static>(
  "MusicCatalogResourceRequestOption_Static",
);

/** The item types MusicCatalogResourceRequest is made concrete for (docs/adr/0032). */
type CatalogItem =
  | Song
  | Album
  | Artist
  | Playlist
  | Genre
  | Station
  | MusicVideo
  | RecordLabel
  | Curator
  | RadioShow;

/** The item types themselves, as `MusicCatalogResourceRequest` takes them. */
type CatalogResourceType =
  | typeof Song
  | typeof Album
  | typeof Artist
  | typeof Playlist
  | typeof Genre
  | typeof Station
  | typeof MusicVideo
  | typeof RecordLabel
  | typeof Curator
  | typeof RadioShow;

/**
 * A type conforming to MusicCatalogSearchable, passed as the type itself: `Song` for Swift's `Song.self`.
 * @availability iOS 15.0+
 */
export type MusicCatalogSearchable =
  | typeof Song
  | typeof Album
  | typeof Artist
  | typeof Playlist
  | typeof Curator
  | typeof MusicVideo
  | typeof RadioShow
  | typeof RecordLabel
  | typeof Station;

const SEARCHABLE_TYPES: Record<MusicCatalogSearchable_Type, MusicCatalogSearchable> = {
  Song,
  Album,
  Artist,
  Playlist,
  Curator,
  MusicVideo,
  RadioShow,
  RecordLabel,
  Station,
};

/** protocol SongFilter: its key paths */
export type SongFilter_KeyPath = "id" | "isrc";
/** protocol AlbumFilter: its key paths */
export type AlbumFilter_KeyPath = "id" | "upc";
/** protocol ArtistFilter: its key paths */
export type ArtistFilter_KeyPath = "id";
/** protocol PlaylistFilter: its key paths */
export type PlaylistFilter_KeyPath = "id";
/** protocol GenreFilter: its key paths */
export type GenreFilter_KeyPath = "id";
/** protocol StationFilter: its key paths */
export type StationFilter_KeyPath = "id";
/** protocol MusicVideoFilter: its key paths */
export type MusicVideoFilter_KeyPath = "id" | "isrc";
/** protocol RecordLabelFilter: its key paths */
export type RecordLabelFilter_KeyPath = "id";
/** protocol CuratorFilter: its key paths */
export type CuratorFilter_KeyPath = "id";
/** protocol RadioShowFilter: its key paths */
export type RadioShowFilter_KeyPath = "id";

// MARK: MusicCatalogSearchRequest

/**
 * struct MusicCatalogSearchRequest
 * @availability iOS 15.0+
 */
export class MusicCatalogSearchRequest {
  static readonly $type = "MusicCatalogSearchRequest";
  readonly $type = "MusicCatalogSearchRequest";
  readonly [NATIVE]: MusicCatalogSearchRequestSpec;

  private constructor(native: MusicCatalogSearchRequestSpec) {
    this[NATIVE] = native;
  }

  /** init(term: String, types: [any MusicCatalogSearchable.Type]) */
  static init(arguments_: {
    term: string;
    types: ReadonlyArray<MusicCatalogSearchable>;
  }): MusicCatalogSearchRequest | MusicKitUnavailableError {
    const members = searchRequestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return new MusicCatalogSearchRequest(
      members.init_(
        arguments_.term,
        arguments_.types.map((type) => type.$type),
      ),
    );
  }

  /** let term: String */
  get term(): string {
    return this[NATIVE].term;
  }

  /** var types: [any MusicCatalogSearchable.Type] { get } */
  get types(): Array<MusicCatalogSearchable> {
    return this[NATIVE].types.map((type) => SEARCHABLE_TYPES[type]);
  }

  /** var limit: Int? */
  get limit(): number | undefined {
    return this[NATIVE].limit;
  }

  set limit(value: number | undefined) {
    this[NATIVE].limit = value;
  }

  /** var offset: Int? */
  get offset(): number | undefined {
    return this[NATIVE].offset;
  }

  set offset(value: number | undefined) {
    this[NATIVE].offset = value;
  }

  /**
   * var includeTopResults: Bool
   * @availability iOS 16.0+
   */
  get includeTopResults(): boolean {
    return this[NATIVE].includeTopResults;
  }

  set includeTopResults(value: boolean) {
    this[NATIVE].includeTopResults = value;
  }

  /** func response() async throws -> MusicCatalogSearchResponse */
  response(): Promise<MusicCatalogSearchResponse | MusicKitError> {
    return this[NATIVE]
      .response()
      .then((native) => new MusicCatalogSearchResponse(native), toMusicKitError);
  }
}

// MARK: MusicCatalogSearchResponse

type TopResultMembers = {
  /** var id: MusicItemID { get } */
  readonly id: MusicItemID;
  /** var title: String { get } */
  readonly title: string;
  /** var artwork: Artwork? { get } */
  readonly artwork: Artwork | undefined;
};

/**
 * enum MusicCatalogSearchResponse.TopResult: `type` is the case, and the property named after
 * it holds the associated value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 16.0+
 */
export type MusicCatalogSearchResponse_TopResult = TopResultMembers &
  (
    | { readonly type: "album"; readonly album: Album }
    | { readonly type: "artist"; readonly artist: Artist }
    | { readonly type: "curator"; readonly curator: Curator }
    | { readonly type: "musicVideo"; readonly musicVideo: MusicVideo }
    | { readonly type: "playlist"; readonly playlist: Playlist }
    | { readonly type: "radioShow"; readonly radioShow: RadioShow }
    | { readonly type: "recordLabel"; readonly recordLabel: RecordLabel }
    | { readonly type: "song"; readonly song: Song }
    | { readonly type: "station"; readonly station: Station }
    | { readonly type: "unknown" }
  );

/** Wraps a native TopResult (MusicCatalogSearchSuggestions.ts uses this too). */
export function wrapTopResult(native: TopResultSpec): MusicCatalogSearchResponse_TopResult {
  const members: TopResultMembers = {
    id: native.id,
    title: native.title,
    artwork: wrapArtwork(native.artwork),
  };
  switch (native.case_) {
    case "album": {
      const value = native.album;
      if (value !== undefined) {
        return { ...members, type: "album", album: new Album(value) };
      }
      break;
    }
    case "artist": {
      const value = native.artist;
      if (value !== undefined) {
        return { ...members, type: "artist", artist: new Artist(value) };
      }
      break;
    }
    case "curator": {
      const value = native.curator;
      if (value !== undefined) {
        return { ...members, type: "curator", curator: new Curator(value) };
      }
      break;
    }
    case "musicVideo": {
      const value = native.musicVideo;
      if (value !== undefined) {
        return { ...members, type: "musicVideo", musicVideo: new MusicVideo(value) };
      }
      break;
    }
    case "playlist": {
      const value = native.playlist;
      if (value !== undefined) {
        return { ...members, type: "playlist", playlist: new Playlist(value) };
      }
      break;
    }
    case "radioShow": {
      const value = native.radioShow;
      if (value !== undefined) {
        return { ...members, type: "radioShow", radioShow: new RadioShow(value) };
      }
      break;
    }
    case "recordLabel": {
      const value = native.recordLabel;
      if (value !== undefined) {
        return { ...members, type: "recordLabel", recordLabel: new RecordLabel(value) };
      }
      break;
    }
    case "song": {
      const value = native.song;
      if (value !== undefined) {
        return { ...members, type: "song", song: new Song(value) };
      }
      break;
    }
    case "station": {
      const value = native.station;
      if (value !== undefined) {
        return { ...members, type: "station", station: new Station(value) };
      }
      break;
    }
    case "unknown":
      break;
  }
  return { ...members, type: "unknown" };
}

/**
 * struct MusicCatalogSearchResponse
 * @availability iOS 15.0+
 */
export class MusicCatalogSearchResponse {
  static readonly $type = "MusicCatalogSearchResponse";
  readonly $type = "MusicCatalogSearchResponse";
  readonly [NATIVE]: MusicCatalogSearchResponseSpec;

  /** Wraps a native response. Get one from `MusicCatalogSearchRequest.response()` instead of calling this. */
  constructor(native: MusicCatalogSearchResponseSpec) {
    this[NATIVE] = native;
  }

  /** let albums: MusicItemCollection<Album> */
  get albums(): MusicItemCollection<Album> {
    return MusicItemCollection.of(this[NATIVE].albums, (native) => new Album(native));
  }

  /** let artists: MusicItemCollection<Artist> */
  get artists(): MusicItemCollection<Artist> {
    return MusicItemCollection.of(this[NATIVE].artists, (native) => new Artist(native));
  }

  /** let curators: MusicItemCollection<Curator> */
  get curators(): MusicItemCollection<Curator> {
    return MusicItemCollection.of(this[NATIVE].curators, (native) => new Curator(native));
  }

  /** let musicVideos: MusicItemCollection<MusicVideo> */
  get musicVideos(): MusicItemCollection<MusicVideo> {
    return MusicItemCollection.of(this[NATIVE].musicVideos, (native) => new MusicVideo(native));
  }

  /** let playlists: MusicItemCollection<Playlist> */
  get playlists(): MusicItemCollection<Playlist> {
    return MusicItemCollection.of(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** let radioShows: MusicItemCollection<RadioShow> */
  get radioShows(): MusicItemCollection<RadioShow> {
    return MusicItemCollection.of(this[NATIVE].radioShows, (native) => new RadioShow(native));
  }

  /** let recordLabels: MusicItemCollection<RecordLabel> */
  get recordLabels(): MusicItemCollection<RecordLabel> {
    return MusicItemCollection.of(this[NATIVE].recordLabels, (native) => new RecordLabel(native));
  }

  /** let songs: MusicItemCollection<Song> */
  get songs(): MusicItemCollection<Song> {
    return MusicItemCollection.of(this[NATIVE].songs, (native) => new Song(native));
  }

  /** let stations: MusicItemCollection<Station> */
  get stations(): MusicItemCollection<Station> {
    return MusicItemCollection.of(this[NATIVE].stations, (native) => new Station(native));
  }

  /**
   * let topResults: MusicItemCollection<MusicCatalogSearchResponse.TopResult>
   * @availability iOS 16.0+
   */
  get topResults(): MusicItemCollection<MusicCatalogSearchResponse_TopResult> {
    return MusicItemCollection.of(this[NATIVE].topResults, wrapTopResult);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

// MARK: MusicCatalogResourceRequest

/**
 * struct MusicCatalogResourceRequestOption
 * @availability iOS 26.4+
 */
export class MusicCatalogResourceRequestOption {
  static readonly $type = "MusicCatalogResourceRequestOption";
  readonly $type = "MusicCatalogResourceRequestOption";
  readonly [NATIVE]: MusicCatalogResourceRequestOptionSpec;

  private constructor(native: MusicCatalogResourceRequestOptionSpec) {
    this[NATIVE] = native;
  }

  /** Wraps a native option. Read `MusicCatalogResourceRequestOption.findEquivalents` instead of calling this. */
  static wrap(native: MusicCatalogResourceRequestOptionSpec): MusicCatalogResourceRequestOption {
    return new MusicCatalogResourceRequestOption(native);
  }

  /**
   * static let findEquivalents: MusicCatalogResourceRequestOption (undefined before iOS 26.4)
   * @availability iOS 26.4+
   */
  static get findEquivalents():
    | MusicCatalogResourceRequestOption
    | undefined
    | MusicKitUnavailableError {
    const members = resourceRequestOptionStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const native = members.findEquivalents;
    return native && new MusicCatalogResourceRequestOption(native);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/** What every `MusicCatalogResourceResponse_<Item>` spec has. */
type NativeResourceResponse<Native> = {
  readonly items: NativeCollection<Native>;
  readonly description: string;
  item(id: string): Native | undefined;
};

/** What every `MusicCatalogResourceRequest_<Item>` spec has. */
type NativeResourceRequest<Native> = {
  limit?: number;
  options: Array<MusicCatalogResourceRequestOptionSpec>;
  response(): Promise<NativeResourceResponse<Native>>;
};

/** How a request reads and writes `properties`, which differs by item type (docs/adr/0032). */
type PropertyAccess<Property> = {
  get: () => Array<Property>;
  set: (value: ReadonlyArray<Property>) => void;
};

/** Genre and Station have no PartialMusicAsyncProperty, so their specs leave `properties` out. */
const noProperties: PropertyAccess<never> = { get: () => [], set: () => undefined };

function stringProperties<Property>(native: {
  properties: Array<Property>;
}): PropertyAccess<Property> {
  return {
    get: () => native.properties,
    set: (value) => {
      native.properties = [...value];
    },
  };
}

function objectProperties_Curator(native: {
  properties: Array<PartialMusicAsyncProperty_Curator>;
}): PropertyAccess<"playlists"> {
  return {
    // Curator has one property, so each native object is `playlists`.
    get: () => native.properties.map((): "playlists" => "playlists"),
    set: (value) => {
      const properties = toNativeProperties_Curator(value);
      // The item types are registered together, so this fails only if none of them is.
      if (!(properties instanceof MusicKitUnavailableError)) {
        native.properties = properties;
      }
    },
  };
}

function objectProperties_RadioShow(native: {
  properties: Array<PartialMusicAsyncProperty_RadioShow>;
}): PropertyAccess<"playlists"> {
  return {
    // RadioShow has one property, so each native object is `playlists`.
    get: () => native.properties.map((): "playlists" => "playlists"),
    set: (value) => {
      const properties = toNativeProperties_RadioShow(value);
      // The item types are registered together, so this fails only if none of them is.
      if (!(properties instanceof MusicKitUnavailableError)) {
        native.properties = properties;
      }
    },
  };
}

/**
 * struct MusicCatalogResourceResponse<MusicItemType>
 * @availability iOS 15.0+
 */
export class MusicCatalogResourceResponse<MusicItemType extends CatalogItem> {
  static readonly $type = "MusicCatalogResourceResponse";
  readonly $type = "MusicCatalogResourceResponse";
  readonly #native: NativeResourceResponse<unknown>;
  readonly #items: () => MusicItemCollection<MusicItemType>;
  readonly #item: (id: MusicItemID) => MusicItemType | undefined;

  private constructor(
    native: NativeResourceResponse<unknown>,
    items: () => MusicItemCollection<MusicItemType>,
    item: (id: MusicItemID) => MusicItemType | undefined,
  ) {
    this.#native = native;
    this.#items = items;
    this.#item = item;
  }

  /** Wraps a native response; each item is wrapped with `wrapItem`. */
  static of<Item extends CatalogItem, Native>(
    native: NativeResourceResponse<Native>,
    wrapItem: (native: Native) => Item,
  ): MusicCatalogResourceResponse<Item> {
    return new MusicCatalogResourceResponse<Item>(
      native,
      () => MusicItemCollection.of(native.items, wrapItem),
      (id) => {
        const found = native.item(id);
        return found === undefined ? undefined : wrapItem(found);
      },
    );
  }

  /** let items: MusicItemCollection<MusicItemType> */
  get items(): MusicItemCollection<MusicItemType> {
    return this.#items();
  }

  /** var description: String { get } */
  get description(): string {
    return this.#native.description;
  }

  /** func item(for id: MusicItemID) -> MusicItemType? (iOS 27.0+; a MusicKitError before) */
  item(arguments_: { for: MusicItemID }): MusicItemType | undefined | MusicKitError {
    const item = this.#item;
    // item(for:) needs iOS 27.0; the native side throws before.
    return callThrowing(() => item(arguments_.for));
  }
}

/**
 * struct MusicCatalogResourceRequest<MusicItemType>
 * @availability iOS 15.0+
 */
export class MusicCatalogResourceRequest<MusicItemType extends CatalogItem> {
  static readonly $type = "MusicCatalogResourceRequest";
  readonly $type = "MusicCatalogResourceRequest";
  readonly #native: NativeResourceRequest<unknown>;
  readonly #properties: PropertyAccess<PartialMusicAsyncProperty<MusicItemType>>;
  readonly #response: () => Promise<MusicCatalogResourceResponse<MusicItemType> | MusicKitError>;

  private constructor(
    native: NativeResourceRequest<unknown>,
    properties: PropertyAccess<PartialMusicAsyncProperty<MusicItemType>>,
    response: () => Promise<MusicCatalogResourceResponse<MusicItemType> | MusicKitError>,
  ) {
    this.#native = native;
    this.#properties = properties;
    this.#response = response;
  }

  static #of<Item extends CatalogItem, Native>(
    native: NativeResourceRequest<Native>,
    properties: PropertyAccess<PartialMusicAsyncProperty<Item>>,
    wrapItem: (native: Native) => Item,
  ): MusicCatalogResourceRequest<Item> {
    return new MusicCatalogResourceRequest<Item>(native, properties, () =>
      native
        .response()
        .then((response) => MusicCatalogResourceResponse.of(response, wrapItem), toMusicKitError),
    );
  }

  /** init() where MusicItemType: MusicCatalogTopLevelResourceRequesting (only Genre): all top-level genres */
  static init(
    type: typeof Genre,
  ): MusicCatalogResourceRequest<Genre> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Song.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Song,
    arguments_: { matching: SongFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Song> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Song.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Song,
    arguments_: { matching: SongFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Song> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Album.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Album,
    arguments_: { matching: AlbumFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Album> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Album.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Album,
    arguments_: { matching: AlbumFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Album> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Artist.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Artist,
    arguments_: { matching: ArtistFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Artist> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Artist.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Artist,
    arguments_: { matching: ArtistFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Artist> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Playlist.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Playlist,
    arguments_: { matching: PlaylistFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Playlist> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Playlist.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Playlist,
    arguments_: { matching: PlaylistFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Playlist> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Genre.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Genre,
    arguments_: { matching: GenreFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Genre> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Genre.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Genre,
    arguments_: { matching: GenreFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Genre> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Station.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Station,
    arguments_: { matching: StationFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Station> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Station.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Station,
    arguments_: { matching: StationFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Station> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<MusicVideo.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof MusicVideo,
    arguments_: { matching: MusicVideoFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<MusicVideo> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<MusicVideo.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof MusicVideo,
    arguments_: { matching: MusicVideoFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<MusicVideo> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<RecordLabel.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof RecordLabel,
    arguments_: { matching: RecordLabelFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<RecordLabel> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<RecordLabel.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof RecordLabel,
    arguments_: { matching: RecordLabelFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<RecordLabel> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Curator.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof Curator,
    arguments_: { matching: CuratorFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<Curator> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<Curator.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof Curator,
    arguments_: { matching: CuratorFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<Curator> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<RadioShow.FilterType, Value>, equalTo value: Value) */
  static init(
    type: typeof RadioShow,
    arguments_: { matching: RadioShowFilter_KeyPath; equalTo: string },
  ): MusicCatalogResourceRequest<RadioShow> | MusicKitError | MusicKitUnavailableError;
  /** init<Value>(matching keyPath: KeyPath<RadioShow.FilterType, Value>, memberOf values: [Value]) */
  static init(
    type: typeof RadioShow,
    arguments_: { matching: RadioShowFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): MusicCatalogResourceRequest<RadioShow> | MusicKitError | MusicKitUnavailableError;
  static init(
    type: CatalogResourceType,
    arguments_?:
      | { matching: MusicItemFilter_KeyPath; equalTo: string }
      | { matching: MusicItemFilter_KeyPath; memberOf: ReadonlyArray<string> },
  ): AnyResourceRequest | MusicKitError | MusicKitUnavailableError {
    if (arguments_ === undefined) {
      const members = resourceRequestStatics();
      if (members instanceof MusicKitUnavailableError) {
        return members;
      }
      return callThrowing((): AnyResourceRequest => {
        const request: MusicCatalogResourceRequest<Genre> = MusicCatalogResourceRequest.#of(
          members.init_Genre(),
          noProperties,
          (item) => new Genre(item),
        );
        return request;
      });
    }
    return "equalTo" in arguments_
      ? MusicCatalogResourceRequest.#matchingEqualTo(type, arguments_.matching, arguments_.equalTo)
      : MusicCatalogResourceRequest.#matchingMemberOf(
          type,
          arguments_.matching,
          arguments_.memberOf,
        );
  }

  /** The equalTo initializer of each item type. */
  static #matchingEqualTo(
    type: CatalogResourceType,
    keyPath: MusicItemFilter_KeyPath,
    value: string,
  ): AnyResourceRequest | MusicKitError | MusicKitUnavailableError {
    const members = resourceRequestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing((): AnyResourceRequest => {
      switch (type.$type) {
        case "Song": {
          const native = members.initMatchingEqualTo_Song(keyPath, value);
          const request: MusicCatalogResourceRequest<Song> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Song(item),
          );
          return request;
        }
        case "Album": {
          const native = members.initMatchingEqualTo_Album(keyPath, value);
          const request: MusicCatalogResourceRequest<Album> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Album(item),
          );
          return request;
        }
        case "Artist": {
          const native = members.initMatchingEqualTo_Artist(keyPath, value);
          const request: MusicCatalogResourceRequest<Artist> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Artist(item),
          );
          return request;
        }
        case "Playlist": {
          const native = members.initMatchingEqualTo_Playlist(keyPath, value);
          const request: MusicCatalogResourceRequest<Playlist> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Playlist(item),
          );
          return request;
        }
        case "Genre": {
          const native = members.initMatchingEqualTo_Genre(keyPath, value);
          const request: MusicCatalogResourceRequest<Genre> = MusicCatalogResourceRequest.#of(
            native,
            noProperties,
            (item) => new Genre(item),
          );
          return request;
        }
        case "Station": {
          const native = members.initMatchingEqualTo_Station(keyPath, value);
          const request: MusicCatalogResourceRequest<Station> = MusicCatalogResourceRequest.#of(
            native,
            noProperties,
            (item) => new Station(item),
          );
          return request;
        }
        case "MusicVideo": {
          const native = members.initMatchingEqualTo_MusicVideo(keyPath, value);
          const request: MusicCatalogResourceRequest<MusicVideo> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new MusicVideo(item),
          );
          return request;
        }
        case "RecordLabel": {
          const native = members.initMatchingEqualTo_RecordLabel(keyPath, value);
          const request: MusicCatalogResourceRequest<RecordLabel> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new RecordLabel(item),
          );
          return request;
        }
        case "Curator": {
          const native = members.initMatchingEqualTo_Curator(keyPath, value);
          const request: MusicCatalogResourceRequest<Curator> = MusicCatalogResourceRequest.#of(
            native,
            objectProperties_Curator(native),
            (item) => new Curator(item),
          );
          return request;
        }
        case "RadioShow": {
          const native = members.initMatchingEqualTo_RadioShow(keyPath, value);
          const request: MusicCatalogResourceRequest<RadioShow> = MusicCatalogResourceRequest.#of(
            native,
            objectProperties_RadioShow(native),
            (item) => new RadioShow(item),
          );
          return request;
        }
      }
    });
  }

  /** The memberOf initializer of each item type. */
  static #matchingMemberOf(
    type: CatalogResourceType,
    keyPath: MusicItemFilter_KeyPath,
    values: ReadonlyArray<string>,
  ): AnyResourceRequest | MusicKitError | MusicKitUnavailableError {
    const members = resourceRequestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const list = [...values];
    return callThrowing((): AnyResourceRequest => {
      switch (type.$type) {
        case "Song": {
          const native = members.initMatchingMemberOf_Song(keyPath, list);
          const request: MusicCatalogResourceRequest<Song> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Song(item),
          );
          return request;
        }
        case "Album": {
          const native = members.initMatchingMemberOf_Album(keyPath, list);
          const request: MusicCatalogResourceRequest<Album> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Album(item),
          );
          return request;
        }
        case "Artist": {
          const native = members.initMatchingMemberOf_Artist(keyPath, list);
          const request: MusicCatalogResourceRequest<Artist> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Artist(item),
          );
          return request;
        }
        case "Playlist": {
          const native = members.initMatchingMemberOf_Playlist(keyPath, list);
          const request: MusicCatalogResourceRequest<Playlist> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new Playlist(item),
          );
          return request;
        }
        case "Genre": {
          const native = members.initMatchingMemberOf_Genre(keyPath, list);
          const request: MusicCatalogResourceRequest<Genre> = MusicCatalogResourceRequest.#of(
            native,
            noProperties,
            (item) => new Genre(item),
          );
          return request;
        }
        case "Station": {
          const native = members.initMatchingMemberOf_Station(keyPath, list);
          const request: MusicCatalogResourceRequest<Station> = MusicCatalogResourceRequest.#of(
            native,
            noProperties,
            (item) => new Station(item),
          );
          return request;
        }
        case "MusicVideo": {
          const native = members.initMatchingMemberOf_MusicVideo(keyPath, list);
          const request: MusicCatalogResourceRequest<MusicVideo> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new MusicVideo(item),
          );
          return request;
        }
        case "RecordLabel": {
          const native = members.initMatchingMemberOf_RecordLabel(keyPath, list);
          const request: MusicCatalogResourceRequest<RecordLabel> = MusicCatalogResourceRequest.#of(
            native,
            stringProperties(native),
            (item) => new RecordLabel(item),
          );
          return request;
        }
        case "Curator": {
          const native = members.initMatchingMemberOf_Curator(keyPath, list);
          const request: MusicCatalogResourceRequest<Curator> = MusicCatalogResourceRequest.#of(
            native,
            objectProperties_Curator(native),
            (item) => new Curator(item),
          );
          return request;
        }
        case "RadioShow": {
          const native = members.initMatchingMemberOf_RadioShow(keyPath, list);
          const request: MusicCatalogResourceRequest<RadioShow> = MusicCatalogResourceRequest.#of(
            native,
            objectProperties_RadioShow(native),
            (item) => new RadioShow(item),
          );
          return request;
        }
      }
    });
  }

  /** var limit: Int? */
  get limit(): number | undefined {
    return this.#native.limit;
  }

  set limit(value: number | undefined) {
    this.#native.limit = value;
  }

  /** var properties: [PartialMusicAsyncProperty<MusicItemType>] */
  get properties(): Array<PartialMusicAsyncProperty<MusicItemType>> {
    return this.#properties.get();
  }

  set properties(value: ReadonlyArray<PartialMusicAsyncProperty<MusicItemType>>) {
    this.#properties.set(value);
  }

  /**
   * var options: [MusicCatalogResourceRequestOption]
   * @availability iOS 26.4+ (empty, and setting it does nothing, before)
   */
  get options(): Array<MusicCatalogResourceRequestOption> {
    return this.#native.options.map((native) => MusicCatalogResourceRequestOption.wrap(native));
  }

  set options(value: ReadonlyArray<MusicCatalogResourceRequestOption>) {
    this.#native.options = value.map((option) => option[NATIVE]);
  }

  /** func response() async throws -> MusicCatalogResourceResponse<MusicItemType> */
  response(): Promise<MusicCatalogResourceResponse<MusicItemType> | MusicKitError> {
    return this.#response();
  }
}

type AnyResourceRequest =
  | MusicCatalogResourceRequest<Song>
  | MusicCatalogResourceRequest<Album>
  | MusicCatalogResourceRequest<Artist>
  | MusicCatalogResourceRequest<Playlist>
  | MusicCatalogResourceRequest<Genre>
  | MusicCatalogResourceRequest<Station>
  | MusicCatalogResourceRequest<MusicVideo>
  | MusicCatalogResourceRequest<RecordLabel>
  | MusicCatalogResourceRequest<Curator>
  | MusicCatalogResourceRequest<RadioShow>;
