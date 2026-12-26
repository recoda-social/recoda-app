// The player types refer to one another, so they share this file.
import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { wrapArtwork } from "./MusicItem.ts";
import type { Artwork, AudioVariant, MusicItemID } from "./MusicItem.ts";
import {
  Album,
  MusicVideo,
  PlayParameters,
  Playlist,
  Playlist_Entry,
  Song,
  Station,
  wrapPlaylist_Entry_Item,
  wrapTrack,
} from "./MusicItems.ts";
import type { Playlist_Entry_Item, Track } from "./MusicItems.ts";
import { wrapRecentlyPlayedMusicItem } from "./MusicRecentlyPlayed.ts";
import type { RecentlyPlayedMusicItem } from "./MusicRecentlyPlayed.ts";
import { callThrowing, DECODE, ENCODE, literal, NATIVE, staticMembers } from "./native.ts";
import type { RecentlyPlayedMusicItem as RecentlyPlayedMusicItemSpec } from "./specs/RecentlyPlayedMusicItem.nitro.ts";
import type { Album as AlbumSpec } from "./specs/Album.nitro.ts";
import type {
  AnyCancellable as AnyCancellableSpec,
  AnyPublisher_Void_Never as AnyPublisherSpec,
  ApplicationMusicPlayer as ApplicationMusicPlayerSpec,
  ApplicationMusicPlayer_Queue as ApplicationMusicPlayer_QueueSpec,
  ApplicationMusicPlayer_Queue_Static,
  ApplicationMusicPlayer_Static,
  MusicPlayer as MusicPlayerSpec,
  MusicPlayer_PlaybackStatus,
  MusicPlayer_Queue as MusicPlayer_QueueSpec,
  MusicPlayer_Queue_Entry as MusicPlayer_Queue_EntrySpec,
  MusicPlayer_Queue_Entry_Item as MusicPlayer_Queue_Entry_ItemSpec,
  MusicPlayer_Queue_Entry_Item_Static,
  MusicPlayer_Queue_Entry_Static,
  MusicPlayer_Queue_EntryInsertionPosition,
  MusicPlayer_Queue_Static,
  MusicPlayer_RepeatMode,
  MusicPlayer_ShuffleMode,
  MusicPlayer_State as MusicPlayer_StateSpec,
  MusicPlayer_Transition as MusicPlayer_TransitionSpec,
  MusicPlayer_Transition_CrossfadeOptions as CrossfadeOptionsSpec,
  MusicPlayer_Transition_Static,
  SystemMusicPlayer as SystemMusicPlayerSpec,
  SystemMusicPlayer_Static,
} from "./specs/MusicPlayer.nitro.ts";
import type { PlayableMusicItem as PlayableMusicItemSpec } from "./specs/PlayableMusicItem.nitro.ts";
import type {
  Playlist as PlaylistSpec,
  Playlist_Entry as Playlist_EntrySpec,
  Playlist_Entry_Item as Playlist_Entry_ItemSpec,
} from "./specs/Playlist.nitro.ts";
import type { Song as SongSpec } from "./specs/Song.nitro.ts";
import type { Station as StationSpec } from "./specs/Station.nitro.ts";
import type { Track as TrackSpec } from "./specs/Track.nitro.ts";

export type {
  MusicPlayer_PlaybackStatus,
  MusicPlayer_Queue_EntryInsertionPosition,
  MusicPlayer_RepeatMode,
  MusicPlayer_ShuffleMode,
} from "./specs/MusicPlayer.nitro.ts";

const queueEntryStatics = staticMembers<MusicPlayer_Queue_Entry_Static>(
  "MusicPlayer_Queue_Entry_Static",
);
const queueEntryItemStatics = staticMembers<MusicPlayer_Queue_Entry_Item_Static>(
  "MusicPlayer_Queue_Entry_Item_Static",
);
const musicPlayer_QueueStatics = staticMembers<MusicPlayer_Queue_Static>(
  "MusicPlayer_Queue_Static",
);
const applicationMusicPlayer_QueueStatics = staticMembers<ApplicationMusicPlayer_Queue_Static>(
  "ApplicationMusicPlayer_Queue_Static",
);
const transitionStatics = staticMembers<MusicPlayer_Transition_Static>(
  "MusicPlayer_Transition_Static",
);
const applicationMusicPlayerStatics = staticMembers<ApplicationMusicPlayer_Static>(
  "ApplicationMusicPlayer_Static",
);
const systemMusicPlayerStatics = staticMembers<SystemMusicPlayer_Static>(
  "SystemMusicPlayer_Static",
);

// MARK: PlayableMusicItem

/**
 * protocol PlayableMusicItem: the item types conforming to it.
 * @availability iOS 15.0+
 */
export type PlayableMusicItem =
  | Song
  | Album
  | Playlist
  | Station
  | Track
  | Playlist_Entry
  | Playlist_Entry_Item
  | RecentlyPlayedMusicItem
  | MusicPlayer_Queue_Entry_Item;

/** A check that a native `any PlayableMusicItem` is the spec named `name` (HybridObject.name). */
function isSpec<Spec extends PlayableMusicItemSpec>(name: string) {
  return (native: PlayableMusicItemSpec): native is Spec => native.name === name;
}

const isSong = isSpec<SongSpec>("Song");
const isAlbum = isSpec<AlbumSpec>("Album");
const isPlaylist = isSpec<PlaylistSpec>("Playlist");
const isStation = isSpec<StationSpec>("Station");
const isTrack = isSpec<TrackSpec>("Track");
const isPlaylistEntry = isSpec<Playlist_EntrySpec>("Playlist_Entry");
const isPlaylistEntryItem = isSpec<Playlist_Entry_ItemSpec>("Playlist_Entry_Item");
const isQueueEntryItem = isSpec<MusicPlayer_Queue_Entry_ItemSpec>("MusicPlayer_Queue_Entry_Item");
const isRecentlyPlayedMusicItem = isSpec<RecentlyPlayedMusicItemSpec>("RecentlyPlayedMusicItem");

function wrapPlayable(native: PlayableMusicItemSpec): PlayableMusicItem | undefined {
  if (isSong(native)) {
    return new Song(native);
  }
  if (isAlbum(native)) {
    return new Album(native);
  }
  if (isPlaylist(native)) {
    return new Playlist(native);
  }
  if (isStation(native)) {
    return new Station(native);
  }
  if (isTrack(native)) {
    return wrapTrack(native);
  }
  if (isPlaylistEntry(native)) {
    return new Playlist_Entry(native);
  }
  if (isPlaylistEntryItem(native)) {
    return wrapPlaylist_Entry_Item(native);
  }
  if (isRecentlyPlayedMusicItem(native)) {
    return wrapRecentlyPlayedMusicItem(native);
  }
  if (isQueueEntryItem(native)) {
    return wrapMusicPlayer_Queue_Entry_Item(native);
  }
  return undefined;
}

// MARK: Combine

/**
 * class AnyCancellable (Combine). The subscription ends on `cancel()`, or when this object is
 * garbage-collected, as in Swift: keep it while you need the updates.
 */
export class AnyCancellable {
  static readonly $type = "AnyCancellable";
  readonly $type = "AnyCancellable";
  readonly [NATIVE]: AnyCancellableSpec;

  constructor(native: AnyCancellableSpec) {
    this[NATIVE] = native;
  }

  /** func cancel() */
  cancel(): void {
    this[NATIVE].cancel();
  }
}

/**
 * struct AnyPublisher<Void, Never> (Combine): `objectWillChange` of an ObservableObject. It sends
 * before the value changes, and JavaScript gets it a moment later, so read the new value in the
 * callback.
 */
export class AnyPublisher_Void_Never {
  static readonly $type = "AnyPublisher_Void_Never";
  readonly $type = "AnyPublisher_Void_Never";
  readonly [NATIVE]: AnyPublisherSpec;

  constructor(native: AnyPublisherSpec) {
    this[NATIVE] = native;
  }

  /** func sink(receiveValue: @escaping () -> Void) -> AnyCancellable */
  sink(arguments_: { receiveValue: () => void }): AnyCancellable {
    return new AnyCancellable(this[NATIVE].sink(arguments_.receiveValue));
  }
}

// MARK: MusicPlayer.State

/**
 * class MusicPlayer.State: ObservableObject
 * @availability iOS 15.0+
 */
export class MusicPlayer_State {
  static readonly $type = "MusicPlayer_State";
  readonly $type = "MusicPlayer_State";
  readonly [NATIVE]: MusicPlayer_StateSpec;

  constructor(native: MusicPlayer_StateSpec) {
    this[NATIVE] = native;
  }

  /** var playbackStatus: MusicPlayer.PlaybackStatus { get } (undefined for a case added in a later SDK) */
  get playbackStatus(): MusicPlayer_PlaybackStatus | undefined {
    return this[NATIVE].playbackStatus;
  }

  /** var playbackRate: Float { get set } */
  get playbackRate(): number {
    return this[NATIVE].playbackRate;
  }

  set playbackRate(value: number) {
    this[NATIVE].playbackRate = value;
  }

  /** var repeatMode: MusicPlayer.RepeatMode? { get set } */
  get repeatMode(): MusicPlayer_RepeatMode | undefined {
    return this[NATIVE].repeatMode;
  }

  set repeatMode(value: MusicPlayer_RepeatMode | undefined) {
    this[NATIVE].repeatMode = value;
  }

  /** var shuffleMode: MusicPlayer.ShuffleMode? { get set } */
  get shuffleMode(): MusicPlayer_ShuffleMode | undefined {
    return this[NATIVE].shuffleMode;
  }

  set shuffleMode(value: MusicPlayer_ShuffleMode | undefined) {
    this[NATIVE].shuffleMode = value;
  }

  /**
   * var audioVariant: AudioVariant? { get }
   * @availability iOS 16.0+
   */
  get audioVariant(): AudioVariant | undefined {
    return this[NATIVE].audioVariant;
  }

  /** var objectWillChange: AnyPublisher<Void, Never> { get } */
  get objectWillChange(): AnyPublisher_Void_Never {
    return new AnyPublisher_Void_Never(this[NATIVE].objectWillChange);
  }
}

// MARK: MusicPlayer.Queue.Entry

/** The members every case of enum MusicPlayer.Queue.Entry.Item has. */
class MusicPlayer_Queue_Entry_ItemMembers {
  static readonly $type = "MusicPlayer_Queue_Entry_Item";
  readonly $type = "MusicPlayer_Queue_Entry_Item";
  readonly [NATIVE]: MusicPlayer_Queue_Entry_ItemSpec;

  constructor(native: MusicPlayer_Queue_Entry_ItemSpec) {
    this[NATIVE] = native;
  }

  /** var id: MusicItemID { get } */
  get id(): MusicItemID {
    return this[NATIVE].id;
  }

  /** var playParameters: PlayParameters? { get } */
  get playParameters(): PlayParameters | undefined {
    const native = this[NATIVE].playParameters;
    return native === undefined ? undefined : new PlayParameters(native);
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

/** case song of enum MusicPlayer.Queue.Entry.Item. */
type MusicPlayer_Queue_Entry_Item_song = { readonly type: "song"; readonly song: Song };

/** case musicVideo of enum MusicPlayer.Queue.Entry.Item. */
type MusicPlayer_Queue_Entry_Item_musicVideo = {
  readonly type: "musicVideo";
  readonly musicVideo: MusicVideo;
};

/** case unknown of enum MusicPlayer.Queue.Entry.Item (Swift's `@unknown default`). */
type MusicPlayer_Queue_Entry_Item_unknown = { readonly type: "unknown" };

/**
 * enum MusicPlayer.Queue.Entry.Item: `type` is the case, and the property named after it holds the
 * associated value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 15.0+
 */
export type MusicPlayer_Queue_Entry_Item = MusicPlayer_Queue_Entry_ItemMembers &
  (
    | MusicPlayer_Queue_Entry_Item_song
    | MusicPlayer_Queue_Entry_Item_musicVideo
    | MusicPlayer_Queue_Entry_Item_unknown
  );

/** The static members of enum MusicPlayer.Queue.Entry.Item. */
export const MusicPlayer_Queue_Entry_Item = {
  $type: literal("MusicPlayer_Queue_Entry_Item"),

  /** init(from decoder: any Decoder) throws: what `JSONDecoder.decode` calls. */
  [DECODE](json: string): MusicPlayer_Queue_Entry_Item | MusicKitError | MusicKitUnavailableError {
    const members = queueEntryItemStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => wrapMusicPlayer_Queue_Entry_Item(members.initFrom(json)));
  },
};

function wrapMusicPlayer_Queue_Entry_Item(
  native: MusicPlayer_Queue_Entry_ItemSpec,
): MusicPlayer_Queue_Entry_Item {
  const members = new MusicPlayer_Queue_Entry_ItemMembers(native);
  switch (native.case_) {
    case "song": {
      const value = native.song;
      if (value === undefined) {
        break;
      }
      const tag: MusicPlayer_Queue_Entry_Item_song = { type: "song", song: new Song(value) };
      return Object.assign(members, tag);
    }
    case "musicVideo": {
      const value = native.musicVideo;
      if (value === undefined) {
        break;
      }
      const tag: MusicPlayer_Queue_Entry_Item_musicVideo = {
        type: "musicVideo",
        musicVideo: new MusicVideo(value),
      };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: MusicPlayer_Queue_Entry_Item_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

/**
 * struct MusicPlayer.Queue.Entry
 * @availability iOS 15.0+
 */
export class MusicPlayer_Queue_Entry {
  static readonly $type = "MusicPlayer_Queue_Entry";
  readonly $type = "MusicPlayer_Queue_Entry";
  readonly [NATIVE]: MusicPlayer_Queue_EntrySpec;

  constructor(native: MusicPlayer_Queue_EntrySpec) {
    this[NATIVE] = native;
  }

  /** init(_ playableMusicItem: any PlayableMusicItem, startTime: TimeInterval? = nil, endTime: TimeInterval? = nil) */
  static init(
    playableMusicItem: PlayableMusicItem,
    arguments_: { startTime?: number; endTime?: number } = {},
  ): MusicPlayer_Queue_Entry | MusicKitError | MusicKitUnavailableError {
    const members = queueEntryStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(
      () =>
        new MusicPlayer_Queue_Entry(
          members.init_(playableMusicItem[NATIVE], arguments_.startTime, arguments_.endTime),
        ),
    );
  }

  /** let id: String */
  get id(): string {
    return this[NATIVE].id;
  }

  /** var title: String { get } */
  get title(): string {
    return this[NATIVE].title;
  }

  /** var subtitle: String? { get } */
  get subtitle(): string | undefined {
    return this[NATIVE].subtitle;
  }

  /** var artwork: Artwork? { get } */
  get artwork(): Artwork | undefined {
    return wrapArtwork(this[NATIVE].artwork);
  }

  /** var item: MusicPlayer.Queue.Entry.Item? { get } */
  get item(): MusicPlayer_Queue_Entry_Item | undefined {
    const native = this[NATIVE].item;
    return native === undefined ? undefined : wrapMusicPlayer_Queue_Entry_Item(native);
  }

  /** var transientItem: (any PlayableMusicItem)? { get } */
  get transientItem(): PlayableMusicItem | undefined {
    const native = this[NATIVE].transientItem;
    return native === undefined ? undefined : wrapPlayable(native);
  }

  /** var isTransient: Bool { get } */
  get isTransient(): boolean {
    return this[NATIVE].isTransient;
  }

  /** var startTime: TimeInterval? { get } */
  get startTime(): number | undefined {
    return this[NATIVE].startTime;
  }

  /** var endTime: TimeInterval? { get } */
  get endTime(): number | undefined {
    return this[NATIVE].endTime;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

// MARK: MusicPlayer.Queue

/**
 * class MusicPlayer.Queue: ObservableObject
 * @availability iOS 15.0+
 */
export class MusicPlayer_Queue<Native extends MusicPlayer_QueueSpec = MusicPlayer_QueueSpec> {
  static readonly $type: string = "MusicPlayer_Queue";
  readonly $type: string = "MusicPlayer_Queue";
  readonly [NATIVE]: Native;

  constructor(native: Native) {
    this[NATIVE] = native;
  }

  /** init<S>(for playableItems: S, startingAt startPlayableItem: S.Element? = nil) */
  static init(arguments_: {
    for: ReadonlyArray<PlayableMusicItem>;
    startingAt?: PlayableMusicItem;
  }): MusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init<S>(_ entries: S, startingAt startEntry: S.Element? = nil) where S.Element == Entry */
  static init(
    entries: ReadonlyArray<MusicPlayer_Queue_Entry>,
    arguments_?: { startingAt?: MusicPlayer_Queue_Entry },
  ): MusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init(album: Album, startingAt startTrack: Track) */
  static init(arguments_: {
    album: Album;
    startingAt: Track;
  }): MusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init(playlist: Playlist, startingAt startPlaylistEntry: Playlist.Entry) */
  static init(arguments_: {
    playlist: Playlist;
    startingAt: Playlist_Entry;
  }): MusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  static init(
    first: QueueInitArgument,
    second?: { startingAt?: MusicPlayer_Queue_Entry },
  ): MusicPlayer_Queue | MusicKitError | MusicKitUnavailableError {
    const members = musicPlayer_QueueStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new MusicPlayer_Queue(initQueue(members, first, second)));
  }

  /** var currentEntry: MusicPlayer.Queue.Entry? { get set } */
  get currentEntry(): MusicPlayer_Queue_Entry | undefined {
    const native = this[NATIVE].currentEntry;
    return native === undefined ? undefined : new MusicPlayer_Queue_Entry(native);
  }

  set currentEntry(value: MusicPlayer_Queue_Entry | undefined) {
    this[NATIVE].currentEntry = value?.[NATIVE];
  }

  /**
   * var affectsListeningHistory: Bool { get set }
   * @availability iOS 26.4+ (undefined, and setting it does nothing, before)
   */
  get affectsListeningHistory(): boolean | undefined {
    return this[NATIVE].affectsListeningHistory;
  }

  set affectsListeningHistory(value: boolean | undefined) {
    this[NATIVE].affectsListeningHistory = value;
  }

  /** func insert<S>(_ playableItems: S, position: EntryInsertionPosition) async throws where S.Element: PlayableMusicItem */
  insert(
    playableItems: ReadonlyArray<PlayableMusicItem>,
    arguments_: { position: MusicPlayer_Queue_EntryInsertionPosition },
  ): Promise<MusicKitError | undefined>;
  /** func insert<S>(_ entries: S, position: EntryInsertionPosition) async throws where S.Element == Entry */
  insert(
    entries: ReadonlyArray<MusicPlayer_Queue_Entry>,
    arguments_: { position: MusicPlayer_Queue_EntryInsertionPosition },
  ): Promise<MusicKitError | undefined>;
  /** func insert<PlayableMusicItemType>(_ playableItem: PlayableMusicItemType, position: EntryInsertionPosition) async throws */
  insert(
    playableItem: PlayableMusicItem,
    arguments_: { position: MusicPlayer_Queue_EntryInsertionPosition },
  ): Promise<MusicKitError | undefined>;
  /** func insert(_ entry: Entry, position: EntryInsertionPosition) async throws */
  insert(
    entry: MusicPlayer_Queue_Entry,
    arguments_: { position: MusicPlayer_Queue_EntryInsertionPosition },
  ): Promise<MusicKitError | undefined>;
  insert(
    items: InsertArgument,
    arguments_: { position: MusicPlayer_Queue_EntryInsertionPosition },
  ): Promise<MusicKitError | undefined> {
    const native = this[NATIVE];
    const position = arguments_.position;
    const inserted = callThrowing((): Promise<void> => {
      if (!isArray(items)) {
        if (isQueueEntry(items)) {
          return native.insertEntry(items[NATIVE], position);
        }
        return native.insertItem(items[NATIVE], position);
      }
      const list: ReadonlyArray<PlayableMusicItem | MusicPlayer_Queue_Entry> = items;
      const entries = list.filter(isQueueEntry);
      if (entries.length === list.length) {
        return native.insertEntries(
          entries.map((entry) => entry[NATIVE]),
          position,
        );
      }
      const playables = list.filter(isPlayable);
      return native.insertItems(
        playables.map((item) => item[NATIVE]),
        position,
      );
    });
    if (inserted instanceof Error) {
      return Promise.resolve(inserted);
    }
    return inserted.then(() => undefined, toMusicKitError);
  }

  /** var objectWillChange: AnyPublisher<Void, Never> { get } */
  get objectWillChange(): AnyPublisher_Void_Never {
    return new AnyPublisher_Void_Never(this[NATIVE].objectWillChange);
  }
}

/** The first argument of the MusicPlayer.Queue initializers. */
type QueueInitArgument =
  | ReadonlyArray<MusicPlayer_Queue_Entry>
  | { for: ReadonlyArray<PlayableMusicItem>; startingAt?: PlayableMusicItem }
  | { album: Album; startingAt: Track }
  | { playlist: Playlist; startingAt: Playlist_Entry };

/** The initializers MusicPlayer.Queue and ApplicationMusicPlayer.Queue share in their statics. */
type QueueInitializers<Queue> = {
  initFor(playableItems: Array<PlayableMusicItemSpec>, startingAt?: PlayableMusicItemSpec): Queue;
  init_(
    entries: Array<MusicPlayer_Queue_EntrySpec>,
    startingAt?: MusicPlayer_Queue_EntrySpec,
  ): Queue;
  initAlbum(album: AlbumSpec, startingAt: TrackSpec): Queue;
  initPlaylist(playlist: PlaylistSpec, startingAt: Playlist_EntrySpec): Queue;
};

function isEntryList(value: QueueInitArgument): value is ReadonlyArray<MusicPlayer_Queue_Entry> {
  return Array.isArray(value);
}

/** Picks the Swift initializer from the argument labels, as Swift does. */
function initQueue<Queue>(
  members: QueueInitializers<Queue>,
  first: QueueInitArgument,
  second: { startingAt?: MusicPlayer_Queue_Entry } | undefined,
): Queue {
  if (isEntryList(first)) {
    return members.init_(
      first.map((entry) => entry[NATIVE]),
      second?.startingAt?.[NATIVE],
    );
  }
  if ("for" in first) {
    return members.initFor(
      first.for.map((item) => item[NATIVE]),
      first.startingAt?.[NATIVE],
    );
  }
  if ("album" in first) {
    return members.initAlbum(first.album[NATIVE], first.startingAt[NATIVE]);
  }
  return members.initPlaylist(first.playlist[NATIVE], first.startingAt[NATIVE]);
}

type InsertArgument =
  | ReadonlyArray<PlayableMusicItem>
  | ReadonlyArray<MusicPlayer_Queue_Entry>
  | PlayableMusicItem
  | MusicPlayer_Queue_Entry;

/** Array.isArray narrows a readonly array poorly, so this keeps the element types. */
function isArray(
  value: InsertArgument,
): value is ReadonlyArray<PlayableMusicItem> | ReadonlyArray<MusicPlayer_Queue_Entry> {
  return Array.isArray(value);
}

function isQueueEntry(
  item: PlayableMusicItem | MusicPlayer_Queue_Entry,
): item is MusicPlayer_Queue_Entry {
  return item instanceof MusicPlayer_Queue_Entry;
}

function isPlayable(item: PlayableMusicItem | MusicPlayer_Queue_Entry): item is PlayableMusicItem {
  return !isQueueEntry(item);
}

/**
 * class ApplicationMusicPlayer.Queue: MusicPlayer.Queue
 * @availability iOS 15.0+
 */
export class ApplicationMusicPlayer_Queue extends MusicPlayer_Queue<ApplicationMusicPlayer_QueueSpec> {
  static override readonly $type: string = "ApplicationMusicPlayer_Queue";
  override readonly $type: string = "ApplicationMusicPlayer_Queue";

  /** init<S>(for playableItems: S, startingAt startPlayableItem: S.Element? = nil) */
  static override init(arguments_: {
    for: ReadonlyArray<PlayableMusicItem>;
    startingAt?: PlayableMusicItem;
  }): ApplicationMusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init<S>(_ entries: S, startingAt startEntry: S.Element? = nil) where S.Element == Entry */
  static override init(
    entries: ReadonlyArray<MusicPlayer_Queue_Entry>,
    arguments_?: { startingAt?: MusicPlayer_Queue_Entry },
  ): ApplicationMusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init(album: Album, startingAt startTrack: Track) */
  static override init(arguments_: {
    album: Album;
    startingAt: Track;
  }): ApplicationMusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  /** init(playlist: Playlist, startingAt startPlaylistEntry: Playlist.Entry) */
  static override init(arguments_: {
    playlist: Playlist;
    startingAt: Playlist_Entry;
  }): ApplicationMusicPlayer_Queue | MusicKitError | MusicKitUnavailableError;
  static override init(
    first: QueueInitArgument,
    second?: { startingAt?: MusicPlayer_Queue_Entry },
  ): ApplicationMusicPlayer_Queue | MusicKitError | MusicKitUnavailableError {
    const members = applicationMusicPlayer_QueueStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    return callThrowing(() => new ApplicationMusicPlayer_Queue(initQueue(members, first, second)));
  }

  /**
   * var entries: ApplicationMusicPlayer.Queue.Entries { get set }. The array is a copy, as Entries is
   * a struct in Swift: assign a new array to change the queue.
   */
  get entries(): Array<MusicPlayer_Queue_Entry> {
    return this[NATIVE].entries.map((native) => new MusicPlayer_Queue_Entry(native));
  }

  set entries(value: ReadonlyArray<MusicPlayer_Queue_Entry>) {
    this[NATIVE].entries = value.map((entry) => entry[NATIVE]);
  }
}

// MARK: MusicPlayer.Transition

/**
 * struct MusicPlayer.Transition.CrossfadeOptions
 * @availability iOS 18.0+
 */
export class MusicPlayer_Transition_CrossfadeOptions {
  static readonly $type = "MusicPlayer_Transition_CrossfadeOptions";
  readonly $type = "MusicPlayer_Transition_CrossfadeOptions";
  readonly [NATIVE]: CrossfadeOptionsSpec;

  constructor(native: CrossfadeOptionsSpec) {
    this[NATIVE] = native;
  }

  /** init(duration: TimeInterval? = nil) (undefined before iOS 18.0) */
  static init(
    arguments_: { duration?: number } = {},
  ): MusicPlayer_Transition_CrossfadeOptions | undefined | MusicKitUnavailableError {
    const members = transitionStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const native = members.crossfadeOptions_init(arguments_.duration);
    return native && new MusicPlayer_Transition_CrossfadeOptions(native);
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/** The members every case of enum MusicPlayer.Transition has. */
class MusicPlayer_TransitionMembers {
  static readonly $type = "MusicPlayer_Transition";
  readonly $type = "MusicPlayer_Transition";
  readonly [NATIVE]: MusicPlayer_TransitionSpec;

  constructor(native: MusicPlayer_TransitionSpec) {
    this[NATIVE] = native;
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/** case none of enum MusicPlayer.Transition. */
type MusicPlayer_Transition_none = { readonly type: "none" };

/** case crossfade(options:) of enum MusicPlayer.Transition. */
type MusicPlayer_Transition_crossfade = {
  readonly type: "crossfade";
  readonly crossfade: MusicPlayer_Transition_CrossfadeOptions;
};

/** case unknown of enum MusicPlayer.Transition (Swift's `@unknown default`). */
type MusicPlayer_Transition_unknown = { readonly type: "unknown" };

/**
 * enum MusicPlayer.Transition: `type` is the case, and the property named after it holds the
 * associated value. "unknown" is Swift's `@unknown default`.
 * @availability iOS 18.0+
 */
export type MusicPlayer_Transition = MusicPlayer_TransitionMembers &
  (MusicPlayer_Transition_none | MusicPlayer_Transition_crossfade | MusicPlayer_Transition_unknown);

function wrapTransition(native: MusicPlayer_TransitionSpec): MusicPlayer_Transition {
  const members = new MusicPlayer_TransitionMembers(native);
  switch (native.case_) {
    case "none": {
      const tag: MusicPlayer_Transition_none = { type: "none" };
      return Object.assign(members, tag);
    }
    case "crossfade": {
      const options = native.crossfade;
      if (options === undefined) {
        break;
      }
      const tag: MusicPlayer_Transition_crossfade = {
        type: "crossfade",
        crossfade: new MusicPlayer_Transition_CrossfadeOptions(options),
      };
      return Object.assign(members, tag);
    }
    case "unknown":
      break;
  }
  const unknown: MusicPlayer_Transition_unknown = { type: "unknown" };
  return Object.assign(members, unknown);
}

function wrapOptionalTransition(
  native: MusicPlayer_TransitionSpec | undefined,
): MusicPlayer_Transition | undefined {
  return native === undefined ? undefined : wrapTransition(native);
}

/**
 * Swift's `crossfade` names a value and two functions, and a TS name is one or the other, so
 * `crossfade()` is `static let crossfade`.
 */
function crossfade(): MusicPlayer_Transition | undefined | MusicKitUnavailableError;
/** case crossfade(options: CrossfadeOptions) */
function crossfade(arguments_: {
  options: MusicPlayer_Transition_CrossfadeOptions;
}): MusicPlayer_Transition | undefined | MusicKitError | MusicKitUnavailableError;
/** static func crossfade(duration: TimeInterval?) -> MusicPlayer.Transition */
function crossfade(arguments_: {
  duration: number | undefined;
}): MusicPlayer_Transition | undefined | MusicKitUnavailableError;
function crossfade(
  arguments_?:
    | { options: MusicPlayer_Transition_CrossfadeOptions }
    | { duration: number | undefined },
): MusicPlayer_Transition | undefined | MusicKitError | MusicKitUnavailableError {
  const members = transitionStatics();
  if (members instanceof MusicKitUnavailableError) {
    return members;
  }
  if (arguments_ === undefined) {
    return wrapOptionalTransition(members.crossfade);
  }
  if ("options" in arguments_) {
    const options = arguments_.options[NATIVE];
    return callThrowing(() => wrapOptionalTransition(members.crossfadeOptions(options)));
  }
  return wrapOptionalTransition(members.crossfadeDuration(arguments_.duration));
}

/** The static members of enum MusicPlayer.Transition (undefined before iOS 18.0). */
export const MusicPlayer_Transition = {
  $type: literal("MusicPlayer_Transition"),

  /** case none */
  get none(): MusicPlayer_Transition | undefined | MusicKitUnavailableError {
    const members = transitionStatics();
    return members instanceof MusicKitUnavailableError
      ? members
      : wrapOptionalTransition(members.none);
  },

  crossfade,
};

// MARK: MusicPlayer

/**
 * class MusicPlayer: the members ApplicationMusicPlayer and SystemMusicPlayer share.
 * @availability iOS 15.0+
 */
export class MusicPlayer<Native extends MusicPlayerSpec = MusicPlayerSpec> {
  static readonly $type: string = "MusicPlayer";
  readonly $type: string = "MusicPlayer";
  readonly [NATIVE]: Native;

  protected constructor(native: Native) {
    this[NATIVE] = native;
  }

  /** final let state: MusicPlayer.State */
  get state(): MusicPlayer_State {
    return new MusicPlayer_State(this[NATIVE].state);
  }

  /** var isPreparedToPlay: Bool { get } */
  get isPreparedToPlay(): boolean {
    return this[NATIVE].isPreparedToPlay;
  }

  /** var playbackTime: TimeInterval { get set } */
  get playbackTime(): number {
    return this[NATIVE].playbackTime;
  }

  set playbackTime(value: number) {
    this[NATIVE].playbackTime = value;
  }

  /** func prepareToPlay() async throws */
  prepareToPlay(): Promise<MusicKitError | undefined> {
    return this[NATIVE].prepareToPlay().then(() => undefined, toMusicKitError);
  }

  /** func play() async throws */
  play(): Promise<MusicKitError | undefined> {
    return this[NATIVE].play().then(() => undefined, toMusicKitError);
  }

  /** func pause() */
  pause(): void {
    this[NATIVE].pause();
  }

  /** func stop() */
  stop(): void {
    this[NATIVE].stop();
  }

  /** func beginSeekingForward() */
  beginSeekingForward(): void {
    this[NATIVE].beginSeekingForward();
  }

  /** func beginSeekingBackward() */
  beginSeekingBackward(): void {
    this[NATIVE].beginSeekingBackward();
  }

  /** func endSeeking() */
  endSeeking(): void {
    this[NATIVE].endSeeking();
  }

  /** func skipToNextEntry() async throws */
  skipToNextEntry(): Promise<MusicKitError | undefined> {
    return this[NATIVE].skipToNextEntry().then(() => undefined, toMusicKitError);
  }

  /** func restartCurrentEntry() */
  restartCurrentEntry(): void {
    this[NATIVE].restartCurrentEntry();
  }

  /** func skipToPreviousEntry() async throws */
  skipToPreviousEntry(): Promise<MusicKitError | undefined> {
    return this[NATIVE].skipToPreviousEntry().then(() => undefined, toMusicKitError);
  }
}

/**
 * class ApplicationMusicPlayer: MusicPlayer
 * @availability iOS 15.0+
 */
export class ApplicationMusicPlayer extends MusicPlayer<ApplicationMusicPlayerSpec> {
  static override readonly $type: string = "ApplicationMusicPlayer";
  override readonly $type: string = "ApplicationMusicPlayer";

  static #shared: ApplicationMusicPlayer | undefined;

  /** static let shared: ApplicationMusicPlayer */
  static get shared(): ApplicationMusicPlayer | MusicKitUnavailableError {
    if (ApplicationMusicPlayer.#shared !== undefined) {
      return ApplicationMusicPlayer.#shared;
    }
    const members = applicationMusicPlayerStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    ApplicationMusicPlayer.#shared = new ApplicationMusicPlayer(members.shared);
    return ApplicationMusicPlayer.#shared;
  }

  /** var queue: ApplicationMusicPlayer.Queue { get set } */
  get queue(): ApplicationMusicPlayer_Queue {
    return new ApplicationMusicPlayer_Queue(this[NATIVE].queue);
  }

  set queue(value: ApplicationMusicPlayer_Queue) {
    this[NATIVE].queue = value[NATIVE];
  }

  /**
   * var transition: MusicPlayer.Transition { get set }
   * @availability iOS 18.0+ (undefined, and setting it does nothing, before)
   */
  get transition(): MusicPlayer_Transition | undefined {
    return wrapOptionalTransition(this[NATIVE].transition);
  }

  set transition(value: MusicPlayer_Transition | undefined) {
    this[NATIVE].transition = value?.[NATIVE];
  }
}

/**
 * class SystemMusicPlayer: MusicPlayer (the Music app's player)
 * @availability iOS 15.0+
 */
export class SystemMusicPlayer extends MusicPlayer<SystemMusicPlayerSpec> {
  static override readonly $type: string = "SystemMusicPlayer";
  override readonly $type: string = "SystemMusicPlayer";

  static #shared: SystemMusicPlayer | undefined;

  /** static let shared: SystemMusicPlayer */
  static get shared(): SystemMusicPlayer | MusicKitUnavailableError {
    if (SystemMusicPlayer.#shared !== undefined) {
      return SystemMusicPlayer.#shared;
    }
    const members = systemMusicPlayerStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    SystemMusicPlayer.#shared = new SystemMusicPlayer(members.shared);
    return SystemMusicPlayer.#shared;
  }

  /** var queue: MusicPlayer.Queue { get set } */
  get queue(): MusicPlayer_Queue {
    return new MusicPlayer_Queue(this[NATIVE].queue);
  }

  set queue(value: MusicPlayer_Queue) {
    this[NATIVE].queue = value[NATIVE];
  }
}
