import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork } from "./MusicItem.ts";
import type { Artwork, MusicItemID } from "./MusicItem.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import {
  Album,
  MusicVideo,
  PlayParameters,
  Playlist,
  Song,
  Station,
  wrapTrack,
} from "./MusicItems.ts";
import type { Track } from "./MusicItems.ts";
import { callThrowing, DECODE, ENCODE, literal, NATIVE, staticMembers } from "./native.ts";
import type {
  MusicRecentlyPlayedRequest as MusicRecentlyPlayedRequestSpec,
  MusicRecentlyPlayedRequest_Static,
  MusicRecentlyPlayedResponse as MusicRecentlyPlayedResponseSpec,
} from "./specs/MusicRecentlyPlayed.nitro.ts";
import type {
  RecentlyPlayedMusicItem as RecentlyPlayedMusicItemSpec,
  RecentlyPlayedMusicItem_Static,
} from "./specs/RecentlyPlayedMusicItem.nitro.ts";

const recentlyPlayedMusicItemStatics = staticMembers<RecentlyPlayedMusicItem_Static>(
  "RecentlyPlayedMusicItem_Static",
);
const requestStatics = staticMembers<MusicRecentlyPlayedRequest_Static>(
  "MusicRecentlyPlayedRequest_Static",
);

/** The members every case of enum RecentlyPlayedMusicItem has. */
class RecentlyPlayedMusicItemMembers {
  static readonly $type = "RecentlyPlayedMusicItem";
  readonly $type = "RecentlyPlayedMusicItem";
  readonly [NATIVE]: RecentlyPlayedMusicItemSpec;

  constructor(native: RecentlyPlayedMusicItemSpec) {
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

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    const native = this[NATIVE].playParameters;
    return native === undefined ? undefined : new PlayParameters(native);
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

/** case album of enum RecentlyPlayedMusicItem. */
type RecentlyPlayedMusicItem_album = { readonly type: "album"; readonly album: Album };

/** case playlist of enum RecentlyPlayedMusicItem. */
type RecentlyPlayedMusicItem_playlist = { readonly type: "playlist"; readonly playlist: Playlist };

/** case station of enum RecentlyPlayedMusicItem. */
type RecentlyPlayedMusicItem_station = { readonly type: "station"; readonly station: Station };

/** case unknown of enum RecentlyPlayedMusicItem (Swift's `@unknown default`). */
type RecentlyPlayedMusicItem_unknown = { readonly type: "unknown" };

/**
 * enum RecentlyPlayedMusicItem: `type` is the case, and the property named after it holds the associated
 * value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 16.0+
 */
export type RecentlyPlayedMusicItem = RecentlyPlayedMusicItemMembers &
  (
    | RecentlyPlayedMusicItem_album
    | RecentlyPlayedMusicItem_playlist
    | RecentlyPlayedMusicItem_station
    | RecentlyPlayedMusicItem_unknown
  );

/** The static members of enum RecentlyPlayedMusicItem. */
export const RecentlyPlayedMusicItem = {
  $type: literal("RecentlyPlayedMusicItem"),

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  [DECODE](json: string): RecentlyPlayedMusicItem | MusicKitError | MusicKitUnavailableError {
    const members = recentlyPlayedMusicItemStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => wrapRecentlyPlayedMusicItem(members.initFrom(json)));
  },
};

/** Wraps a native RecentlyPlayedMusicItem. */
export function wrapRecentlyPlayedMusicItem(
  native: RecentlyPlayedMusicItemSpec,
): RecentlyPlayedMusicItem {
  const members = new RecentlyPlayedMusicItemMembers(native);
  switch (native.case_) {
    case "album": {
      const value = native.album;
      if (value === undefined) {
        break;
      }
      const tag: RecentlyPlayedMusicItem_album = { type: "album", album: new Album(value) };
      return Object.assign(members, tag);
    }
    case "playlist": {
      const value = native.playlist;
      if (value === undefined) {
        break;
      }
      const tag: RecentlyPlayedMusicItem_playlist = {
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
      const tag: RecentlyPlayedMusicItem_station = { type: "station", station: new Station(value) };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: RecentlyPlayedMusicItem_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

/** The item types conforming to MusicRecentlyPlayedRequestable, by $type. */
type RecentlyPlayedRequestables = {
  MusicVideo: MusicVideo;
  RecentlyPlayedMusicItem: RecentlyPlayedMusicItem;
  Song: Song;
  Station: Station;
  Track: Track;
};

/**
 * A type conforming to MusicRecentlyPlayedRequestable.
 * @availability iOS 16.0+
 */
export type MusicRecentlyPlayedRequestable =
  RecentlyPlayedRequestables[keyof RecentlyPlayedRequestables];

/** How a response reads the items of one item type. */
type ItemKind<Item> = {
  readonly items: (
    native: MusicRecentlyPlayedResponseSpec,
  ) => MusicItemCollection<Item> | undefined;
};

type ItemKinds = {
  readonly [Name in keyof RecentlyPlayedRequestables]: ItemKind<RecentlyPlayedRequestables[Name]>;
};

const ITEM_KINDS: ItemKinds = {
  MusicVideo: {
    items: (native) =>
      MusicItemCollection.ofOptional(native.musicVideos, (item) => new MusicVideo(item)),
  },
  RecentlyPlayedMusicItem: {
    items: (native) =>
      MusicItemCollection.ofOptional(native.recentlyPlayedMusicItems, wrapRecentlyPlayedMusicItem),
  },
  Song: {
    items: (native) => MusicItemCollection.ofOptional(native.songs, (item) => new Song(item)),
  },
  Station: {
    items: (native) => MusicItemCollection.ofOptional(native.stations, (item) => new Station(item)),
  },
  Track: { items: (native) => MusicItemCollection.ofOptional(native.tracks, wrapTrack) },
};

/**
 * struct MusicRecentlyPlayedResponse<MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicRecentlyPlayedResponse<MusicItemType extends MusicRecentlyPlayedRequestable> {
  static readonly $type = "MusicRecentlyPlayedResponse";
  readonly $type = "MusicRecentlyPlayedResponse";
  readonly [NATIVE]: MusicRecentlyPlayedResponseSpec;
  readonly #kind: ItemKind<MusicItemType>;

  constructor(native: MusicRecentlyPlayedResponseSpec, kind: ItemKind<MusicItemType>) {
    this[NATIVE] = native;
    this.#kind = kind;
  }

  /** let items: MusicItemCollection<MusicItemType> */
  get items(): MusicItemCollection<MusicItemType> {
    // The native side puts the items in the property for the request's item type.
    return this.#kind.items(this[NATIVE]) ?? MusicItemCollection.empty();
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicRecentlyPlayedRequest<MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicRecentlyPlayedRequest<MusicItemType extends MusicRecentlyPlayedRequestable> {
  static readonly $type = "MusicRecentlyPlayedRequest";
  readonly $type = "MusicRecentlyPlayedRequest";
  readonly [NATIVE]: MusicRecentlyPlayedRequestSpec;
  readonly #kind: ItemKind<MusicItemType>;

  private constructor(native: MusicRecentlyPlayedRequestSpec, kind: ItemKind<MusicItemType>) {
    this[NATIVE] = native;
    this.#kind = kind;
  }

  /** init(): `MusicRecentlyPlayedRequest.init(Song)` for Swift's `MusicRecentlyPlayedRequest<Song>()` */
  static init<Name extends keyof RecentlyPlayedRequestables>(musicItemType: {
    readonly $type: Name;
  }):
    | MusicRecentlyPlayedRequest<RecentlyPlayedRequestables[Name]>
    | MusicKitError
    | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const kind = ITEM_KINDS[musicItemType.$type];
    return callThrowing(
      () =>
        new MusicRecentlyPlayedRequest<RecentlyPlayedRequestables[Name]>(
          members.init_(musicItemType.$type),
          kind,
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

  /** func response() async throws -> MusicRecentlyPlayedResponse<MusicItemType> */
  response(): Promise<MusicRecentlyPlayedResponse<MusicItemType> | MusicKitError> {
    const kind = this.#kind;
    return this[NATIVE]
      .response()
      .then((native) => new MusicRecentlyPlayedResponse(native, kind), toMusicKitError);
  }
}

/**
 * typealias MusicRecentlyPlayedContainerRequest = MusicRecentlyPlayedRequest<RecentlyPlayedMusicItem>
 * @availability iOS 16.0+
 */
export type MusicRecentlyPlayedContainerRequest =
  MusicRecentlyPlayedRequest<RecentlyPlayedMusicItem>;

/**
 * typealias MusicRecentlyPlayedContainerResponse = MusicRecentlyPlayedResponse<RecentlyPlayedMusicItem>
 * @availability iOS 16.0+
 */
export type MusicRecentlyPlayedContainerResponse =
  MusicRecentlyPlayedResponse<RecentlyPlayedMusicItem>;
