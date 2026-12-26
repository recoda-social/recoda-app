import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork } from "./MusicItem.ts";
import type { Artwork, MusicItemID } from "./MusicItem.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import {
  Album,
  Artist,
  Genre,
  MusicVideo,
  Playlist,
  Playlist_Entry,
  Song,
  wrapTrack,
} from "./MusicItems.ts";
import type { Track } from "./MusicItems.ts";
import { callThrowing, NATIVE, staticMembers } from "./native.ts";
import type {
  MusicLibrary as MusicLibrarySpec,
  MusicLibrary_Static,
  MusicLibraryFilter_KeyPath,
  MusicLibraryRequest as MusicLibraryRequestSpec,
  MusicLibraryRequest_Static,
  MusicLibraryResponse as MusicLibraryResponseSpec,
  MusicLibrarySearchable_Type,
  MusicLibrarySearchRequest as MusicLibrarySearchRequestSpec,
  MusicLibrarySearchRequest_Static,
  MusicLibrarySearchResponse as MusicLibrarySearchResponseSpec,
  MusicLibrarySearchResponse_TopResult as TopResultSpec,
  MusicLibrarySection as MusicLibrarySectionSpec,
  MusicLibrarySectionedRequest as MusicLibrarySectionedRequestSpec,
  MusicLibrarySectionedRequest_Static,
  MusicLibrarySectionedResponse as MusicLibrarySectionedResponseSpec,
  TitledSection as TitledSectionSpec,
} from "./specs/MusicLibrary.nitro.ts";

export type { MusicLibrary_Error } from "./specs/MusicLibrary.nitro.ts";

const requestStatics = staticMembers<MusicLibraryRequest_Static>("MusicLibraryRequest_Static");
const sectionedRequestStatics = staticMembers<MusicLibrarySectionedRequest_Static>(
  "MusicLibrarySectionedRequest_Static",
);
const searchRequestStatics = staticMembers<MusicLibrarySearchRequest_Static>(
  "MusicLibrarySearchRequest_Static",
);
const libraryStatics = staticMembers<MusicLibrary_Static>("MusicLibrary_Static");

/** Runs a native call that returns nothing, and returns its failure as a value. */
function runVoid(call: () => void): MusicKitError | undefined {
  return callThrowing((): undefined => {
    call();
    return undefined;
  });
}

/** The arguments of the library filter methods, by Swift's argument labels. */
type LibraryFilterArgument =
  | { matching: MusicLibraryFilter_KeyPath; contains: string | LibraryRelatedItem }
  | { matching: MusicLibraryFilter_KeyPath; equalTo: string | boolean | undefined }
  | { matching: MusicLibraryFilter_KeyPath; memberOf: ReadonlyArray<string> }
  | { text: string };

/** The native object of a related item. */
type LibraryRelatedItemSpec = LibraryRelatedItem[typeof NATIVE];

/** One request's native filter methods (filter, filterItems or filterSections). */
type NativeFilter = {
  contains(keyPath: MusicLibraryFilter_KeyPath, text: string): void;
  containsRelatedItem:
    | ((keyPath: MusicLibraryFilter_KeyPath, item: LibraryRelatedItemSpec) => void)
    | undefined;
  equalTo(keyPath: MusicLibraryFilter_KeyPath, value: string | undefined): void;
  equalToBool(keyPath: MusicLibraryFilter_KeyPath, value: boolean | undefined): void;
  memberOf(keyPath: MusicLibraryFilter_KeyPath, values: Array<string>): void;
  text(text: string): void;
};

/** Picks the Swift filter method from the argument labels, as Swift does. */
function applyFilter(
  native: NativeFilter,
  argument: LibraryFilterArgument,
): MusicKitError | undefined {
  return runVoid(() => {
    if ("text" in argument) {
      native.text(argument.text);
    } else if ("contains" in argument) {
      const value = argument.contains;
      if (typeof value === "string") {
        native.contains(argument.matching, value);
      } else {
        if (native.containsRelatedItem === undefined) {
          // The types rule this out: Swift's section filters have no relationship overload.
          throw new Error(
            "MusicLibrarySectionedRequest#unsupported: section filters take no related item",
          );
        }
        native.containsRelatedItem(argument.matching, value[NATIVE]);
      }
    } else if ("equalTo" in argument) {
      const value = argument.equalTo;
      if (typeof value === "boolean" || BOOL_KEY_PATHS.has(argument.matching)) {
        native.equalToBool(argument.matching, typeof value === "boolean" ? value : undefined);
      } else {
        native.equalTo(argument.matching, value);
      }
    } else {
      native.memberOf(argument.matching, [...argument.memberOf]);
    }
  });
}

// MARK: Item types

/** The item types conforming to MusicLibraryRequestable, by $type. */
type LibraryRequestables = {
  Album: Album;
  Artist: Artist;
  Genre: Genre;
  MusicVideo: MusicVideo;
  Playlist: Playlist;
  Playlist_Entry: Playlist_Entry;
  Song: Song;
  Track: Track;
};

/**
 * A type conforming to MusicLibraryRequestable.
 * @availability iOS 16.0+
 */
export type MusicLibraryRequestable = LibraryRequestables[keyof LibraryRequestables];

/** The section types conforming to MusicLibrarySectionRequestable, by $type. */
type LibrarySectionRequestables = {
  TitledSection: TitledSection;
  Album: Album;
  Artist: Artist;
  Genre: Genre;
  Playlist: Playlist;
};

/**
 * A type conforming to MusicLibrarySectionRequestable.
 * @availability iOS 16.0+
 */
export type MusicLibrarySectionRequestable =
  LibrarySectionRequestables[keyof LibrarySectionRequestables];

/** The item types a relationship filter takes. */
type LibraryRelatedItem = Album | Artist | Genre | Playlist;

/**
 * The key paths of each type's Library<Type>Filter and Library<Type>SortProperties protocols, by
 * how a request can use them: `contains` (String), `equalTo` (String or MusicItemID),
 * `equalToBool` (Bool?), `memberOf` (MusicItemID), `related` (a relationship and its item type)
 * and `sort`. TitledSection is not MusicLibraryRequestable, so it has none.
 */
type LibraryFilterKeyPaths = {
  Album: {
    contains: "title" | "artistName";
    equalTo: "id" | "title" | "artistName";
    equalToBool: "isCompilation";
    memberOf: "id";
    related: { artists: Artist; genres: Genre };
    sort:
      | "artistName"
      | "releaseDate"
      | "title"
      | "trackCount"
      | "lastPlayedDate"
      | "libraryAddedDate";
  };
  Artist: {
    contains: "name";
    equalTo: "id" | "name";
    equalToBool: never;
    memberOf: "id";
    related: { genres: Genre; playlists: Playlist };
    sort: "albumCount" | "libraryAddedDate" | "name";
  };
  Genre: {
    contains: "name";
    equalTo: "id" | "name";
    equalToBool: never;
    memberOf: "id";
    related: Record<never, never>;
    sort: "libraryAddedDate" | "name";
  };
  MusicVideo: {
    contains: "albumTitle" | "artistName" | "title";
    equalTo: "id" | "albumTitle" | "artistName" | "title";
    equalToBool: never;
    memberOf: "id";
    related: { albums: Album; artists: Artist; genres: Genre };
    sort:
      | "albumTitle"
      | "artistName"
      | "duration"
      | "lastPlayedDate"
      | "libraryAddedDate"
      | "playCount"
      | "title"
      | "trackNumber";
  };
  Playlist: {
    contains: "name";
    equalTo: "id" | "name";
    equalToBool: never;
    memberOf: "id";
    related: Record<never, never>;
    sort: "lastPlayedDate" | "libraryAddedDate" | "name";
  };
  Playlist_Entry: {
    contains: never;
    equalTo: "id";
    equalToBool: never;
    memberOf: "id";
    related: Record<never, never>;
    sort: never;
  };
  Song: {
    contains: "albumTitle" | "artistName" | "composerName" | "title";
    equalTo: "id" | "albumTitle" | "artistName" | "composerName" | "title";
    equalToBool: never;
    memberOf: "id";
    related: { albums: Album; artists: Artist; genres: Genre };
    sort:
      | "albumTitle"
      | "artistName"
      | "composerName"
      | "discNumber"
      | "duration"
      | "lastPlayedDate"
      | "libraryAddedDate"
      | "playCount"
      | "title"
      | "trackNumber";
  };
  Track: {
    contains: "albumTitle" | "artistName" | "title";
    equalTo: "id" | "albumTitle" | "artistName" | "title";
    equalToBool: never;
    memberOf: "id";
    related: { albums: Album; artists: Artist; genres: Genre };
    sort:
      | "albumTitle"
      | "artistName"
      | "discNumber"
      | "duration"
      | "lastPlayedDate"
      | "libraryAddedDate"
      | "playCount"
      | "title"
      | "trackNumber";
  };
  TitledSection: {
    contains: never;
    equalTo: never;
    equalToBool: never;
    memberOf: never;
    related: Record<never, never>;
    sort: never;
  };
};

/** The key paths of `Item`'s library filter and sort properties. */
export type LibraryFilters<Item extends { readonly $type: keyof LibraryFilterKeyPaths }> =
  LibraryFilterKeyPaths[Item["$type"]];

const BOOL_KEY_PATHS: ReadonlySet<MusicLibraryFilter_KeyPath> = new Set(["isCompilation"]);

/** The item collections of a response or a section, one property per item type. */
type NativeItemFields = Pick<
  MusicLibraryResponseSpec,
  | "albums"
  | "artists"
  | "genres"
  | "musicVideos"
  | "playlists"
  | "playlistEntries"
  | "songs"
  | "tracks"
>;

/** How a response or a section reads the items of one item type. */
type ItemKind<Item> = {
  readonly items: (fields: NativeItemFields) => MusicItemCollection<Item> | undefined;
};

type ItemKinds = {
  readonly [Name in keyof LibraryRequestables]: ItemKind<LibraryRequestables[Name]>;
};

const ITEM_KINDS: ItemKinds = {
  Album: {
    items: (fields) => MusicItemCollection.ofOptional(fields.albums, (native) => new Album(native)),
  },
  Artist: {
    items: (fields) =>
      MusicItemCollection.ofOptional(fields.artists, (native) => new Artist(native)),
  },
  Genre: {
    items: (fields) => MusicItemCollection.ofOptional(fields.genres, (native) => new Genre(native)),
  },
  MusicVideo: {
    items: (fields) =>
      MusicItemCollection.ofOptional(fields.musicVideos, (native) => new MusicVideo(native)),
  },
  Playlist: {
    items: (fields) =>
      MusicItemCollection.ofOptional(fields.playlists, (native) => new Playlist(native)),
  },
  Playlist_Entry: {
    items: (fields) =>
      MusicItemCollection.ofOptional(
        fields.playlistEntries,
        (native) => new Playlist_Entry(native),
      ),
  },
  Song: {
    items: (fields) => MusicItemCollection.ofOptional(fields.songs, (native) => new Song(native)),
  },
  Track: { items: (fields) => MusicItemCollection.ofOptional(fields.tracks, wrapTrack) },
};

function itemsOf<Item>(kind: ItemKind<Item>, fields: NativeItemFields): MusicItemCollection<Item> {
  // The native side puts the items in the property for the request's item type.
  return kind.items(fields) ?? MusicItemCollection.empty();
}

/** How a section reads its SectionType value. */
type SectionKind<Section> = {
  readonly value: (native: MusicLibrarySectionSpec) => Section | undefined;
};

type SectionKinds = {
  readonly [Name in keyof LibrarySectionRequestables]: SectionKind<
    LibrarySectionRequestables[Name]
  >;
};

const SECTION_KINDS: SectionKinds = {
  TitledSection: {
    value: (native) =>
      native.titledSection === undefined ? undefined : new TitledSection(native.titledSection),
  },
  Album: { value: (native) => (native.album === undefined ? undefined : new Album(native.album)) },
  Artist: {
    value: (native) => (native.artist === undefined ? undefined : new Artist(native.artist)),
  },
  Genre: { value: (native) => (native.genre === undefined ? undefined : new Genre(native.genre)) },
  Playlist: {
    value: (native) => (native.playlist === undefined ? undefined : new Playlist(native.playlist)),
  },
};

// MARK: MusicLibraryRequest

/**
 * struct MusicLibraryResponse<MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicLibraryResponse<MusicItemType extends MusicLibraryRequestable> {
  static readonly $type = "MusicLibraryResponse";
  readonly $type = "MusicLibraryResponse";
  readonly [NATIVE]: MusicLibraryResponseSpec;
  readonly #kind: ItemKind<MusicItemType>;

  constructor(native: MusicLibraryResponseSpec, kind: ItemKind<MusicItemType>) {
    this[NATIVE] = native;
    this.#kind = kind;
  }

  /** let items: MusicItemCollection<MusicItemType> */
  get items(): MusicItemCollection<MusicItemType> {
    return itemsOf(this.#kind, this[NATIVE]);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicLibraryRequest<MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicLibraryRequest<MusicItemType extends MusicLibraryRequestable> {
  static readonly $type = "MusicLibraryRequest";
  readonly $type = "MusicLibraryRequest";
  readonly [NATIVE]: MusicLibraryRequestSpec;
  readonly #kind: ItemKind<MusicItemType>;

  private constructor(native: MusicLibraryRequestSpec, kind: ItemKind<MusicItemType>) {
    this[NATIVE] = native;
    this.#kind = kind;
  }

  /** init(): `MusicLibraryRequest.init(Song)` for Swift's `MusicLibraryRequest<Song>()` */
  static init<Name extends keyof LibraryRequestables>(musicItemType: {
    readonly $type: Name;
  }): MusicLibraryRequest<LibraryRequestables[Name]> | MusicKitError | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const kind = ITEM_KINDS[musicItemType.$type];
    return callThrowing(
      () =>
        new MusicLibraryRequest<LibraryRequestables[Name]>(
          members.init_(musicItemType.$type),
          kind,
        ),
    );
  }

  /** var limit: Int */
  get limit(): number {
    return this[NATIVE].limit;
  }

  set limit(value: number) {
    this[NATIVE].limit = value;
  }

  /** var offset: Int */
  get offset(): number {
    return this[NATIVE].offset;
  }

  set offset(value: number) {
    this[NATIVE].offset = value;
  }

  /** var includeOnlyDownloadedContent: Bool */
  get includeOnlyDownloadedContent(): boolean {
    return this[NATIVE].includeOnlyDownloadedContent;
  }

  set includeOnlyDownloadedContent(value: boolean) {
    this[NATIVE].includeOnlyDownloadedContent = value;
  }

  /** mutating func filter(matching keyPath: KeyPath<MusicItemType.LibraryFilter, String>, contains text: String) */
  filter(arguments_: {
    matching: LibraryFilters<MusicItemType>["contains"];
    contains: string;
  }): MusicKitError | undefined;
  /** mutating func filter<RelatedMusicItemType>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, MusicItemCollection<RelatedMusicItemType>?>, contains relatedItem: RelatedMusicItemType) */
  filter<Path extends keyof LibraryFilters<MusicItemType>["related"]>(arguments_: {
    matching: Path;
    contains: LibraryFilters<MusicItemType>["related"][Path];
  }): MusicKitError | undefined;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, equalTo value: Value) (String or MusicItemID) */
  filter(arguments_: {
    matching: LibraryFilters<MusicItemType>["equalTo"];
    equalTo: string | undefined;
  }): MusicKitError | undefined;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filter(arguments_: {
    matching: LibraryFilters<MusicItemType>["equalToBool"];
    equalTo: boolean | undefined;
  }): MusicKitError | undefined;
  /** mutating func filter<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, memberOf values: [Value]) (MusicItemID) */
  filter(arguments_: {
    matching: LibraryFilters<MusicItemType>["memberOf"];
    memberOf: ReadonlyArray<string>;
  }): MusicKitError | undefined;
  /** mutating func filter(text: String) */
  filter(arguments_: { text: string }): MusicKitError | undefined;
  filter(arguments_: LibraryFilterArgument): MusicKitError | undefined {
    const native = this[NATIVE];
    return applyFilter(
      {
        contains: (keyPath, text) => native.filterMatchingContains(keyPath, text),
        containsRelatedItem: (keyPath, item) =>
          native.filterMatchingContainsRelatedItem(keyPath, item),
        equalTo: (keyPath, value) => native.filterMatchingEqualTo(keyPath, value),
        equalToBool: (keyPath, value) => native.filterMatchingEqualToBool(keyPath, value),
        memberOf: (keyPath, values) => native.filterMatchingMemberOf(keyPath, values),
        text: (text) => native.filterText(text),
      },
      arguments_,
    );
  }

  /** mutating func sort<Value>(by keyPath: KeyPath<MusicItemType.LibrarySortProperties, Value>, ascending: Bool) */
  sort(arguments_: {
    by: LibraryFilters<MusicItemType>["sort"];
    ascending: boolean;
  }): MusicKitError | undefined {
    const native = this[NATIVE];
    return runVoid(() => native.sortBy(arguments_.by, arguments_.ascending));
  }

  /** func response() async throws -> MusicLibraryResponse<MusicItemType> */
  response(): Promise<MusicLibraryResponse<MusicItemType> | MusicKitError> {
    const kind = this.#kind;
    return this[NATIVE]
      .response()
      .then((native) => new MusicLibraryResponse(native, kind), toMusicKitError);
  }
}

// MARK: MusicLibrarySectionedRequest

/**
 * struct TitledSection
 * @availability iOS 16.0+
 */
export class TitledSection {
  static readonly $type = "TitledSection";
  readonly $type = "TitledSection";
  readonly [NATIVE]: TitledSectionSpec;

  constructor(native: TitledSectionSpec) {
    this[NATIVE] = native;
  }

  /** var id: MusicItemID { get } */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** let title: String */
  get title(): string {
    return this[NATIVE].title;
  }
}

/**
 * struct MusicLibrarySection<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicLibrarySection<
  SectionType extends MusicLibrarySectionRequestable,
  MusicItemType extends MusicLibraryRequestable,
> {
  static readonly $type = "MusicLibrarySection";
  readonly $type = "MusicLibrarySection";
  readonly [NATIVE]: MusicLibrarySectionSpec;
  readonly #sectionKind: SectionKind<SectionType>;
  readonly #itemKind: ItemKind<MusicItemType>;

  constructor(
    native: MusicLibrarySectionSpec,
    sectionKind: SectionKind<SectionType>,
    itemKind: ItemKind<MusicItemType>,
  ) {
    this[NATIVE] = native;
    this.#sectionKind = sectionKind;
    this.#itemKind = itemKind;
  }

  /** var id: MusicItemID { get } */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /**
   * subscript<T>(dynamicMember keyPath: KeyPath<SectionType, T>) -> T: the SectionType value, whose
   * members the subscript reads. Swift's `section.title` is `section.sectionValue?.title`.
   */
  get sectionValue(): SectionType | undefined {
    return this.#sectionKind.value(this[NATIVE]);
  }

  /** let items: MusicItemCollection<MusicItemType> */
  get items(): MusicItemCollection<MusicItemType> {
    return itemsOf(this.#itemKind, this[NATIVE]);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicLibrarySectionedResponse<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicLibrarySectionedResponse<
  SectionType extends MusicLibrarySectionRequestable,
  MusicItemType extends MusicLibraryRequestable,
> {
  static readonly $type = "MusicLibrarySectionedResponse";
  readonly $type = "MusicLibrarySectionedResponse";
  readonly [NATIVE]: MusicLibrarySectionedResponseSpec;
  readonly #sectionKind: SectionKind<SectionType>;
  readonly #itemKind: ItemKind<MusicItemType>;

  constructor(
    native: MusicLibrarySectionedResponseSpec,
    sectionKind: SectionKind<SectionType>,
    itemKind: ItemKind<MusicItemType>,
  ) {
    this[NATIVE] = native;
    this.#sectionKind = sectionKind;
    this.#itemKind = itemKind;
  }

  /** let sections: [MusicLibrarySection<SectionType, MusicItemType>] */
  get sections(): Array<MusicLibrarySection<SectionType, MusicItemType>> {
    return this[NATIVE].sections.map(
      (native) => new MusicLibrarySection(native, this.#sectionKind, this.#itemKind),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicLibrarySectionedRequest<SectionType, MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicLibrarySectionedRequest<
  SectionType extends MusicLibrarySectionRequestable,
  MusicItemType extends MusicLibraryRequestable,
> {
  static readonly $type = "MusicLibrarySectionedRequest";
  readonly $type = "MusicLibrarySectionedRequest";
  readonly [NATIVE]: MusicLibrarySectionedRequestSpec;
  readonly #sectionKind: SectionKind<SectionType>;
  readonly #itemKind: ItemKind<MusicItemType>;

  private constructor(
    native: MusicLibrarySectionedRequestSpec,
    sectionKind: SectionKind<SectionType>,
    itemKind: ItemKind<MusicItemType>,
  ) {
    this[NATIVE] = native;
    this.#sectionKind = sectionKind;
    this.#itemKind = itemKind;
  }

  /** init(): `MusicLibrarySectionedRequest.init(Album, Song)` for `MusicLibrarySectionedRequest<Album, Song>()` */
  static init<
    SectionName extends keyof LibrarySectionRequestables,
    ItemName extends keyof LibraryRequestables,
  >(
    sectionType: { readonly $type: SectionName },
    musicItemType: { readonly $type: ItemName },
  ):
    | MusicLibrarySectionedRequest<
        LibrarySectionRequestables[SectionName],
        LibraryRequestables[ItemName]
      >
    | MusicKitError
    | MusicKitUnavailableError {
    const members = sectionedRequestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const sectionKind = SECTION_KINDS[sectionType.$type];
    const itemKind = ITEM_KINDS[musicItemType.$type];
    return callThrowing(
      () =>
        new MusicLibrarySectionedRequest<
          LibrarySectionRequestables[SectionName],
          LibraryRequestables[ItemName]
        >(members.init_(sectionType.$type, musicItemType.$type), sectionKind, itemKind),
    );
  }

  /** var limit: Int */
  get limit(): number {
    return this[NATIVE].limit;
  }

  set limit(value: number) {
    this[NATIVE].limit = value;
  }

  /** var offset: Int */
  get offset(): number {
    return this[NATIVE].offset;
  }

  set offset(value: number) {
    this[NATIVE].offset = value;
  }

  /** var includeOnlyDownloadedContent: Bool */
  get includeOnlyDownloadedContent(): boolean {
    return this[NATIVE].includeOnlyDownloadedContent;
  }

  set includeOnlyDownloadedContent(value: boolean) {
    this[NATIVE].includeOnlyDownloadedContent = value;
  }

  /** mutating func filterItems(matching keyPath: KeyPath<MusicItemType.LibraryFilter, String>, contains text: String) */
  filterItems(arguments_: {
    matching: LibraryFilters<MusicItemType>["contains"];
    contains: string;
  }): MusicKitError | undefined;
  /** mutating func filterItems<RelatedMusicItemType>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, MusicItemCollection<RelatedMusicItemType>?>, contains relatedItem: RelatedMusicItemType) */
  filterItems<Path extends keyof LibraryFilters<MusicItemType>["related"]>(arguments_: {
    matching: Path;
    contains: LibraryFilters<MusicItemType>["related"][Path];
  }): MusicKitError | undefined;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, equalTo value: Value) (String or MusicItemID) */
  filterItems(arguments_: {
    matching: LibraryFilters<MusicItemType>["equalTo"];
    equalTo: string | undefined;
  }): MusicKitError | undefined;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filterItems(arguments_: {
    matching: LibraryFilters<MusicItemType>["equalToBool"];
    equalTo: boolean | undefined;
  }): MusicKitError | undefined;
  /** mutating func filterItems<Value>(matching keyPath: KeyPath<MusicItemType.LibraryFilter, Value>, memberOf values: [Value]) (MusicItemID) */
  filterItems(arguments_: {
    matching: LibraryFilters<MusicItemType>["memberOf"];
    memberOf: ReadonlyArray<string>;
  }): MusicKitError | undefined;
  /** mutating func filterItems(text: String) */
  filterItems(arguments_: { text: string }): MusicKitError | undefined;
  filterItems(arguments_: LibraryFilterArgument): MusicKitError | undefined {
    const native = this[NATIVE];
    return applyFilter(
      {
        contains: (keyPath, text) => native.filterItemsMatchingContains(keyPath, text),
        containsRelatedItem: (keyPath, item) =>
          native.filterItemsMatchingContainsRelatedItem(keyPath, item),
        equalTo: (keyPath, value) => native.filterItemsMatchingEqualTo(keyPath, value),
        equalToBool: (keyPath, value) => native.filterItemsMatchingEqualToBool(keyPath, value),
        memberOf: (keyPath, values) => native.filterItemsMatchingMemberOf(keyPath, values),
        text: (text) => native.filterItemsText(text),
      },
      arguments_,
    );
  }

  /** mutating func sortItems<Value>(by keyPath: KeyPath<MusicItemType.LibrarySortProperties, Value>, ascending: Bool) */
  sortItems(arguments_: {
    by: LibraryFilters<MusicItemType>["sort"];
    ascending: boolean;
  }): MusicKitError | undefined {
    const native = this[NATIVE];
    return runVoid(() => native.sortItemsBy(arguments_.by, arguments_.ascending));
  }

  /** mutating func filterSections(matching keyPath: KeyPath<SectionType.LibraryFilter, String>, contains text: String) */
  filterSections(arguments_: {
    matching: LibraryFilters<SectionType>["contains"];
    contains: string;
  }): MusicKitError | undefined;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Value>, equalTo value: Value) (String or MusicItemID) */
  filterSections(arguments_: {
    matching: LibraryFilters<SectionType>["equalTo"];
    equalTo: string | undefined;
  }): MusicKitError | undefined;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Bool?>, equalTo value: Bool?) */
  filterSections(arguments_: {
    matching: LibraryFilters<SectionType>["equalToBool"];
    equalTo: boolean | undefined;
  }): MusicKitError | undefined;
  /** mutating func filterSections<Value>(matching keyPath: KeyPath<SectionType.LibraryFilter, Value>, memberOf values: [Value]) (MusicItemID) */
  filterSections(arguments_: {
    matching: LibraryFilters<SectionType>["memberOf"];
    memberOf: ReadonlyArray<string>;
  }): MusicKitError | undefined;
  /** mutating func filterSections(text: String) */
  filterSections(arguments_: { text: string }): MusicKitError | undefined;
  filterSections(arguments_: LibraryFilterArgument): MusicKitError | undefined {
    const native = this[NATIVE];
    return applyFilter(
      {
        contains: (keyPath, text) => native.filterSectionsMatchingContains(keyPath, text),
        containsRelatedItem: undefined,
        equalTo: (keyPath, value) => native.filterSectionsMatchingEqualTo(keyPath, value),
        equalToBool: (keyPath, value) => native.filterSectionsMatchingEqualToBool(keyPath, value),
        memberOf: (keyPath, values) => native.filterSectionsMatchingMemberOf(keyPath, values),
        text: (text) => native.filterSectionsText(text),
      },
      arguments_,
    );
  }

  /** mutating func sortSections<Value>(by keyPath: KeyPath<SectionType.LibrarySortProperties, Value>, ascending: Bool) */
  sortSections(arguments_: {
    by: LibraryFilters<SectionType>["sort"];
    ascending: boolean;
  }): MusicKitError | undefined {
    const native = this[NATIVE];
    return runVoid(() => native.sortSectionsBy(arguments_.by, arguments_.ascending));
  }

  /** func response() async throws -> MusicLibrarySectionedResponse<SectionType, MusicItemType> */
  response(): Promise<MusicLibrarySectionedResponse<SectionType, MusicItemType> | MusicKitError> {
    const sectionKind = this.#sectionKind;
    const itemKind = this.#itemKind;
    return this[NATIVE]
      .response()
      .then(
        (native) => new MusicLibrarySectionedResponse(native, sectionKind, itemKind),
        toMusicKitError,
      );
  }
}

// MARK: MusicLibrarySearchRequest

/**
 * A type conforming to MusicLibrarySearchable, passed as the type itself.
 * @availability iOS 16.0+
 */
export type MusicLibrarySearchable =
  | typeof Album
  | typeof Artist
  | typeof MusicVideo
  | typeof Playlist
  | typeof Song;

const LIBRARY_SEARCHABLE_TYPES: Record<MusicLibrarySearchable_Type, MusicLibrarySearchable> = {
  Album,
  Artist,
  MusicVideo,
  Playlist,
  Song,
};

type TopResultMembers = {
  /** var id: MusicItemID { get } */
  readonly id: MusicItemID;
  /** var title: String { get } */
  readonly title: string;
  /** var artwork: Artwork? { get } */
  readonly artwork: Artwork | undefined;
  /** var description: String { get } */
  readonly description: string;
};

/**
 * enum MusicLibrarySearchResponse.TopResult: `type` is the case, and the property named after it
 * holds the associated value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 16.0+
 */
export type MusicLibrarySearchResponse_TopResult = TopResultMembers &
  (
    | { readonly type: "album"; readonly album: Album }
    | { readonly type: "artist"; readonly artist: Artist }
    | { readonly type: "musicVideo"; readonly musicVideo: MusicVideo }
    | { readonly type: "playlist"; readonly playlist: Playlist }
    | { readonly type: "song"; readonly song: Song }
    | { readonly type: "unknown" }
  );

function wrapTopResult(native: TopResultSpec): MusicLibrarySearchResponse_TopResult {
  const members: TopResultMembers = {
    id: native.id,
    title: native.title,
    artwork: wrapArtwork(native.artwork),
    description: native.description,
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
    case "song": {
      const value = native.song;
      if (value !== undefined) {
        return { ...members, type: "song", song: new Song(value) };
      }
      break;
    }
    case "unknown":
      break;
  }
  return { ...members, type: "unknown" };
}

/**
 * struct MusicLibrarySearchResponse
 * @availability iOS 16.0+
 */
export class MusicLibrarySearchResponse {
  static readonly $type = "MusicLibrarySearchResponse";
  readonly $type = "MusicLibrarySearchResponse";
  readonly [NATIVE]: MusicLibrarySearchResponseSpec;

  constructor(native: MusicLibrarySearchResponseSpec) {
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

  /** let musicVideos: MusicItemCollection<MusicVideo> */
  get musicVideos(): MusicItemCollection<MusicVideo> {
    return MusicItemCollection.of(this[NATIVE].musicVideos, (native) => new MusicVideo(native));
  }

  /** let playlists: MusicItemCollection<Playlist> */
  get playlists(): MusicItemCollection<Playlist> {
    return MusicItemCollection.of(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** let songs: MusicItemCollection<Song> */
  get songs(): MusicItemCollection<Song> {
    return MusicItemCollection.of(this[NATIVE].songs, (native) => new Song(native));
  }

  /** let topResults: MusicItemCollection<MusicLibrarySearchResponse.TopResult> */
  get topResults(): MusicItemCollection<MusicLibrarySearchResponse_TopResult> {
    return MusicItemCollection.of(this[NATIVE].topResults, wrapTopResult);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicLibrarySearchRequest
 * @availability iOS 16.0+
 */
export class MusicLibrarySearchRequest {
  static readonly $type = "MusicLibrarySearchRequest";
  readonly $type = "MusicLibrarySearchRequest";
  readonly [NATIVE]: MusicLibrarySearchRequestSpec;

  private constructor(native: MusicLibrarySearchRequestSpec) {
    this[NATIVE] = native;
  }

  /** init(term: String, types: [any MusicLibrarySearchable.Type]) */
  static init(arguments_: {
    term: string;
    types: ReadonlyArray<MusicLibrarySearchable>;
  }): MusicLibrarySearchRequest | MusicKitError | MusicKitUnavailableError {
    const members = searchRequestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(
      () =>
        new MusicLibrarySearchRequest(
          members.init_(
            arguments_.term,
            arguments_.types.map((type) => type.$type),
          ),
        ),
    );
  }

  /** let term: String */
  get term(): string {
    return this[NATIVE].term;
  }

  /** var types: [any MusicLibrarySearchable.Type] { get } */
  get types(): Array<MusicLibrarySearchable> {
    return this[NATIVE].types.map((type) => LIBRARY_SEARCHABLE_TYPES[type]);
  }

  /** var includeTopResults: Bool */
  get includeTopResults(): boolean {
    return this[NATIVE].includeTopResults;
  }

  set includeTopResults(value: boolean) {
    this[NATIVE].includeTopResults = value;
  }

  /** var limit: Int */
  get limit(): number {
    return this[NATIVE].limit;
  }

  set limit(value: number) {
    this[NATIVE].limit = value;
  }

  /** func response() async throws -> MusicLibrarySearchResponse */
  response(): Promise<MusicLibrarySearchResponse | MusicKitError> {
    return this[NATIVE]
      .response()
      .then((native) => new MusicLibrarySearchResponse(native), toMusicKitError);
  }
}

// MARK: MusicLibrary

/**
 * The types conforming to MusicLibraryAddable and MusicPlaylistAddable (the same types).
 * @availability iOS 16.0+
 */
export type MusicLibraryAddable = Album | MusicVideo | Playlist | Playlist_Entry | Song | Track;

/** @see MusicLibraryAddable */
export type MusicPlaylistAddable = MusicLibraryAddable;

/**
 * class MusicLibrary
 * @availability iOS 16.0+
 */
export class MusicLibrary {
  static readonly $type = "MusicLibrary";
  readonly $type = "MusicLibrary";
  readonly [NATIVE]: MusicLibrarySpec;
  static #shared: MusicLibrary | undefined;

  private constructor(native: MusicLibrarySpec) {
    this[NATIVE] = native;
  }

  /** static let shared: MusicLibrary */
  static get shared(): MusicLibrary | MusicKitUnavailableError {
    if (MusicLibrary.#shared !== undefined) {
      return MusicLibrary.#shared;
    }
    const members = libraryStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    MusicLibrary.#shared = new MusicLibrary(members.shared);
    return MusicLibrary.#shared;
  }

  /** func add<MusicItemType>(_ item: MusicItemType) async throws where MusicItemType: MusicLibraryAddable */
  add(item: MusicLibraryAddable): Promise<MusicKitError | undefined>;
  /** func add<MusicItemType>(_ item: MusicItemType, to playlist: Playlist) async throws -> Playlist where MusicItemType: MusicPlaylistAddable */
  add(item: MusicPlaylistAddable, arguments_: { to: Playlist }): Promise<Playlist | MusicKitError>;
  add(
    item: MusicLibraryAddable,
    arguments_?: { to: Playlist },
  ): Promise<Playlist | MusicKitError | undefined> {
    const native = this[NATIVE];
    const called = callThrowing(() =>
      arguments_ === undefined
        ? native.add(item[NATIVE]).then(() => undefined)
        : native.addTo(item[NATIVE], arguments_.to[NATIVE]).then((result) => new Playlist(result)),
    );
    return called instanceof Error ? Promise.resolve(called) : called.catch(toMusicKitError);
  }

  /**
   * func createPlaylist(name: String, description: String? = nil, authorDisplayName: String? = nil) async throws -> Playlist,
   * or with `items`: func createPlaylist<S>(name: String, description: String? = nil, authorDisplayName: String? = nil, items: S) async throws -> Playlist where S.Element: MusicPlaylistAddable.
   * The items must all be of one type, as S.Element is one type in Swift.
   */
  createPlaylist<Item extends MusicPlaylistAddable>(arguments_: {
    name: string;
    description?: string;
    authorDisplayName?: string;
    items?: ReadonlyArray<Item>;
  }): Promise<Playlist | MusicKitError> {
    const native = this[NATIVE];
    const { name, description, authorDisplayName, items } = arguments_;
    const called = callThrowing(() =>
      items === undefined
        ? native.createPlaylist(name, description, authorDisplayName)
        : native.createPlaylistItems(
            name,
            description,
            authorDisplayName,
            items.map((item) => item[NATIVE]),
          ),
    );
    return called instanceof Error
      ? Promise.resolve(called)
      : called.then((result) => new Playlist(result), toMusicKitError);
  }

  /**
   * func edit(_ playlist: Playlist, name: String? = nil, description: String? = nil, authorDisplayName: String? = nil) async throws -> Playlist,
   * or with `items`: func edit<S>(_ playlist: Playlist, name: String? = nil, description: String? = nil, authorDisplayName: String? = nil, items: S) async throws -> Playlist where S.Element: MusicPlaylistAddable.
   * The items must all be of one type, as S.Element is one type in Swift.
   */
  edit<Item extends MusicPlaylistAddable>(
    playlist: Playlist,
    arguments_: {
      name?: string;
      description?: string;
      authorDisplayName?: string;
      items?: ReadonlyArray<Item>;
    } = {},
  ): Promise<Playlist | MusicKitError> {
    const native = this[NATIVE];
    const { name, description, authorDisplayName, items } = arguments_;
    const called = callThrowing(() =>
      items === undefined
        ? native.edit(playlist[NATIVE], name, description, authorDisplayName)
        : native.editItems(
            playlist[NATIVE],
            name,
            description,
            authorDisplayName,
            items.map((item) => item[NATIVE]),
          ),
    );
    return called instanceof Error
      ? Promise.resolve(called)
      : called.then((result) => new Playlist(result), toMusicKitError);
  }
}
