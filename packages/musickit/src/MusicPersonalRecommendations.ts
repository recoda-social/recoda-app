import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork } from "./MusicItem.ts";
import type { Artwork, MusicItemID } from "./MusicItem.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import { Album, Playlist, Station } from "./MusicItems.ts";
import { callThrowing, DECODE, ENCODE, literal, NATIVE, staticMembers } from "./native.ts";
import type {
  MusicPersonalRecommendation as MusicPersonalRecommendationSpec,
  MusicPersonalRecommendation_Item as MusicPersonalRecommendation_ItemSpec,
  MusicPersonalRecommendation_Item_Static,
  MusicPersonalRecommendation_Static,
  MusicPersonalRecommendationItem_Type,
  MusicPersonalRecommendationsRequest as MusicPersonalRecommendationsRequestSpec,
  MusicPersonalRecommendationsRequest_Static,
  MusicPersonalRecommendationsResponse as MusicPersonalRecommendationsResponseSpec,
} from "./specs/MusicPersonalRecommendation.nitro.ts";

const recommendationStatics = staticMembers<MusicPersonalRecommendation_Static>(
  "MusicPersonalRecommendation_Static",
);
const recommendationItemStatics = staticMembers<MusicPersonalRecommendation_Item_Static>(
  "MusicPersonalRecommendation_Item_Static",
);
const requestStatics = staticMembers<MusicPersonalRecommendationsRequest_Static>(
  "MusicPersonalRecommendationsRequest_Static",
);

/**
 * A type conforming to MusicPersonalRecommendationItem, passed as the type itself.
 * @availability iOS 16.0+
 */
export type MusicPersonalRecommendationItem = typeof Album | typeof Playlist | typeof Station;

const RECOMMENDATION_ITEM_TYPES: Record<
  MusicPersonalRecommendationItem_Type,
  MusicPersonalRecommendationItem
> = { Album, Playlist, Station };

/** The members every case of enum MusicPersonalRecommendation.Item has. */
class MusicPersonalRecommendation_ItemMembers {
  static readonly $type = "MusicPersonalRecommendation_Item";
  readonly $type = "MusicPersonalRecommendation_Item";
  readonly [NATIVE]: MusicPersonalRecommendation_ItemSpec;

  constructor(native: MusicPersonalRecommendation_ItemSpec) {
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

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var subtitle: String? { get } */
  get subtitle(): string | undefined {
    return this[NATIVE].subtitle;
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

/** case album of enum MusicPersonalRecommendation.Item. */
type MusicPersonalRecommendation_Item_album = { readonly type: "album"; readonly album: Album };

/** case playlist of enum MusicPersonalRecommendation.Item. */
type MusicPersonalRecommendation_Item_playlist = {
  readonly type: "playlist";
  readonly playlist: Playlist;
};

/** case station of enum MusicPersonalRecommendation.Item. */
type MusicPersonalRecommendation_Item_station = {
  readonly type: "station";
  readonly station: Station;
};

/** case unknown of enum MusicPersonalRecommendation.Item (Swift's `@unknown default`). */
type MusicPersonalRecommendation_Item_unknown = { readonly type: "unknown" };

/**
 * enum MusicPersonalRecommendation.Item: `type` is the case, and the property named after it holds the associated
 * value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 16.0+
 */
export type MusicPersonalRecommendation_Item = MusicPersonalRecommendation_ItemMembers &
  (
    | MusicPersonalRecommendation_Item_album
    | MusicPersonalRecommendation_Item_playlist
    | MusicPersonalRecommendation_Item_station
    | MusicPersonalRecommendation_Item_unknown
  );

/** The static members of enum MusicPersonalRecommendation.Item. */
export const MusicPersonalRecommendation_Item = {
  $type: literal("MusicPersonalRecommendation_Item"),

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  [DECODE](
    json: string,
  ): MusicPersonalRecommendation_Item | MusicKitError | MusicKitUnavailableError {
    const members = recommendationItemStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => wrapMusicPersonalRecommendation_Item(members.initFrom(json)));
  },
};

/** Wraps a native MusicPersonalRecommendation.Item. */
function wrapMusicPersonalRecommendation_Item(
  native: MusicPersonalRecommendation_ItemSpec,
): MusicPersonalRecommendation_Item {
  const members = new MusicPersonalRecommendation_ItemMembers(native);
  switch (native.case_) {
    case "album": {
      const value = native.album;
      if (value === undefined) {
        break;
      }
      const tag: MusicPersonalRecommendation_Item_album = {
        type: "album",
        album: new Album(value),
      };
      return Object.assign(members, tag);
    }
    case "playlist": {
      const value = native.playlist;
      if (value === undefined) {
        break;
      }
      const tag: MusicPersonalRecommendation_Item_playlist = {
        type: "playlist",
        playlist: new Playlist(value),
      };
      return Object.assign(members, tag);
    }
    case "station": {
      const value = native.station;
      if (value === undefined) {
        break;
      }
      const tag: MusicPersonalRecommendation_Item_station = {
        type: "station",
        station: new Station(value),
      };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: MusicPersonalRecommendation_Item_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

/**
 * struct MusicPersonalRecommendation
 * @availability iOS 16.0+
 */
export class MusicPersonalRecommendation {
  static readonly $type = "MusicPersonalRecommendation";
  readonly $type = "MusicPersonalRecommendation";
  readonly [NATIVE]: MusicPersonalRecommendationSpec;

  /** Wraps a native MusicPersonalRecommendation. Get one from a request or `JSONDecoder` instead of calling this. */
  constructor(native: MusicPersonalRecommendationSpec) {
    this[NATIVE] = native;
  }

  /** let id: MusicItemID */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** let title: String? */
  get title(): string | undefined {
    return this[NATIVE].title;
  }

  /** let reason: String? */
  get reason(): string | undefined {
    return this[NATIVE].reason;
  }

  /** let nextRefreshDate: Date? */
  get nextRefreshDate(): Date | undefined {
    return this[NATIVE].nextRefreshDate;
  }

  /** var types: [any MusicPersonalRecommendationItem.Type] { get } */
  get types(): Array<MusicPersonalRecommendationItem> {
    return this[NATIVE].types.map((type) => RECOMMENDATION_ITEM_TYPES[type]);
  }

  /** var albums: MusicItemCollection<Album> { get } */
  get albums(): MusicItemCollection<Album> {
    return MusicItemCollection.of(this[NATIVE].albums, (native) => new Album(native));
  }

  /** var playlists: MusicItemCollection<Playlist> { get } */
  get playlists(): MusicItemCollection<Playlist> {
    return MusicItemCollection.of(this[NATIVE].playlists, (native) => new Playlist(native));
  }

  /** var stations: MusicItemCollection<Station> { get } */
  get stations(): MusicItemCollection<Station> {
    return MusicItemCollection.of(this[NATIVE].stations, (native) => new Station(native));
  }

  /** var items: MusicItemCollection<MusicPersonalRecommendation.Item> { get } */
  get items(): MusicItemCollection<MusicPersonalRecommendation_Item> {
    return MusicItemCollection.of(this[NATIVE].items, wrapMusicPersonalRecommendation_Item);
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
  static [DECODE](
    json: string,
  ): MusicPersonalRecommendation | MusicKitError | MusicKitUnavailableError {
    const members = recommendationStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new MusicPersonalRecommendation(members.initFrom(json)));
  }
}

/**
 * struct MusicPersonalRecommendationsResponse
 * @availability iOS 16.0+
 */
export class MusicPersonalRecommendationsResponse {
  static readonly $type = "MusicPersonalRecommendationsResponse";
  readonly $type = "MusicPersonalRecommendationsResponse";
  readonly [NATIVE]: MusicPersonalRecommendationsResponseSpec;

  constructor(native: MusicPersonalRecommendationsResponseSpec) {
    this[NATIVE] = native;
  }

  /** let recommendations: MusicItemCollection<MusicPersonalRecommendation> */
  get recommendations(): MusicItemCollection<MusicPersonalRecommendation> {
    return MusicItemCollection.of(
      this[NATIVE].recommendations,
      (native) => new MusicPersonalRecommendation(native),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicPersonalRecommendationsRequest
 * @availability iOS 16.0+
 */
export class MusicPersonalRecommendationsRequest {
  static readonly $type = "MusicPersonalRecommendationsRequest";
  readonly $type = "MusicPersonalRecommendationsRequest";
  readonly [NATIVE]: MusicPersonalRecommendationsRequestSpec;

  private constructor(native: MusicPersonalRecommendationsRequestSpec) {
    this[NATIVE] = native;
  }

  /** init() */
  static init(): MusicPersonalRecommendationsRequest | MusicKitError | MusicKitUnavailableError;
  /** init<S>(refreshing recommendations: S) where S.Element == MusicPersonalRecommendation */
  static init(arguments_: {
    refreshing: ReadonlyArray<MusicPersonalRecommendation>;
  }): MusicPersonalRecommendationsRequest | MusicKitError | MusicKitUnavailableError;
  static init(arguments_?: {
    refreshing: ReadonlyArray<MusicPersonalRecommendation>;
  }): MusicPersonalRecommendationsRequest | MusicKitError | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(
      () =>
        new MusicPersonalRecommendationsRequest(
          arguments_ === undefined
            ? members.init_()
            : members.initRefreshing(
                arguments_.refreshing.map((recommendation) => recommendation[NATIVE]),
              ),
        ),
    );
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

  /** func response() async throws -> MusicPersonalRecommendationsResponse */
  response(): Promise<MusicPersonalRecommendationsResponse | MusicKitError> {
    return this[NATIVE]
      .response()
      .then((native) => new MusicPersonalRecommendationsResponse(native), toMusicKitError);
  }
}
