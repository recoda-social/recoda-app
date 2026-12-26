import type { HybridObject } from "react-native-nitro-modules";
import type { Album } from "./Album.nitro.ts";
import type { Artwork, AudioVariant } from "./MusicItem.nitro.ts";
import type { MusicVideo } from "./MusicVideo.nitro.ts";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Playlist, Playlist_Entry } from "./Playlist.nitro.ts";
import type { Song } from "./Song.nitro.ts";
import type { Track } from "./Track.nitro.ts";

// MARK: Combine

/**
 * class AnyCancellable (Combine). The subscription ends on `cancel()` or when this object is
 * released, as in Swift.
 */
export interface AnyCancellable extends HybridObject<{ ios: "swift" }> {
  /** func cancel() */
  cancel(): void;
}

/** struct AnyPublisher<Void, Never> (Combine): `objectWillChange` of an ObservableObject. */
export interface AnyPublisher_Void_Never extends HybridObject<{ ios: "swift" }> {
  /** func sink(receiveValue: @escaping (Void) -> Void) -> AnyCancellable */
  sink(receiveValue: () => void): AnyCancellable;
}

// MARK: MusicPlayer

/**
 * enum MusicPlayer.PlaybackStatus
 * @availability iOS 15.0+
 */
export type MusicPlayer_PlaybackStatus =
  | "stopped"
  | "playing"
  | "paused"
  | "interrupted"
  | "seekingForward"
  | "seekingBackward";

/**
 * enum MusicPlayer.RepeatMode
 * @availability iOS 15.0+
 */
export type MusicPlayer_RepeatMode = "none" | "one" | "all";

/**
 * enum MusicPlayer.ShuffleMode
 * @availability iOS 15.0+
 */
export type MusicPlayer_ShuffleMode = "off" | "songs";

/**
 * class MusicPlayer.State: ObservableObject
 * @availability iOS 15.0+
 */
export interface MusicPlayer_State extends HybridObject<{ ios: "swift" }> {
  /** var playbackStatus: MusicPlayer.PlaybackStatus { get } (undefined for a case added in a later SDK) */
  readonly playbackStatus?: MusicPlayer_PlaybackStatus;
  /** var playbackRate: Float { get set } */
  playbackRate: number;
  /** var repeatMode: MusicPlayer.RepeatMode? { get set } */
  repeatMode?: MusicPlayer_RepeatMode;
  /** var shuffleMode: MusicPlayer.ShuffleMode? { get set } */
  shuffleMode?: MusicPlayer_ShuffleMode;
  /** var audioVariant: AudioVariant? { get } (iOS 16.0+) */
  readonly audioVariant?: AudioVariant;
  /** var objectWillChange: AnyPublisher<Void, Never> { get } */
  readonly objectWillChange: AnyPublisher_Void_Never;
}

/**
 * enum MusicPlayer.Queue.EntryInsertionPosition
 * @availability iOS 15.0+
 */
export type MusicPlayer_Queue_EntryInsertionPosition = "afterCurrentEntry" | "tail";

/** enum MusicPlayer.Queue.Entry.Item: its case names, and "unknown" for Swift's `@unknown default`. */
export type MusicPlayer_Queue_Entry_Item_Case = "song" | "musicVideo" | "unknown";

/**
 * enum MusicPlayer.Queue.Entry.Item. The associated value is read through the property named
 * after the case.
 * @availability iOS 15.0+
 */
export interface MusicPlayer_Queue_Entry_Item extends PlayableMusicItem {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: MusicPlayer_Queue_Entry_Item_Case;
  /** case song(Song) */
  readonly song?: Song;
  /** case musicVideo(MusicVideo) */
  readonly musicVideo?: MusicVideo;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of enum MusicPlayer.Queue.Entry.Item. */
export interface MusicPlayer_Queue_Entry_Item_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): MusicPlayer_Queue_Entry_Item;
}

/**
 * struct MusicPlayer.Queue.Entry
 * @availability iOS 15.0+
 */
export interface MusicPlayer_Queue_Entry extends HybridObject<{ ios: "swift" }> {
  /** let id: String */
  readonly id: string;
  /** var title: String { get } */
  readonly title: string;
  /** var subtitle: String? { get } */
  readonly subtitle?: string;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var item: MusicPlayer.Queue.Entry.Item? { get } */
  readonly item?: MusicPlayer_Queue_Entry_Item;
  /** var transientItem: (any PlayableMusicItem)? { get } */
  readonly transientItem?: PlayableMusicItem;
  /** var isTransient: Bool { get } */
  readonly isTransient: boolean;
  /** var startTime: TimeInterval? { get } */
  readonly startTime?: number;
  /** var endTime: TimeInterval? { get } */
  readonly endTime?: number;
  /** var description: String { get } */
  readonly description: string;
}

/** The static members of struct MusicPlayer.Queue.Entry. */
export interface MusicPlayer_Queue_Entry_Static extends HybridObject<{ ios: "swift" }> {
  /** init(_ playableMusicItem: any PlayableMusicItem, startTime: TimeInterval? = nil, endTime: TimeInterval? = nil) */
  init_(
    playableMusicItem: PlayableMusicItem,
    startTime?: number,
    endTime?: number,
  ): MusicPlayer_Queue_Entry;
}

/**
 * class MusicPlayer.Queue: ObservableObject
 * @availability iOS 15.0+
 */
export interface MusicPlayer_Queue extends HybridObject<{ ios: "swift" }> {
  /** var currentEntry: MusicPlayer.Queue.Entry? { get set } */
  currentEntry?: MusicPlayer_Queue_Entry;
  /** var affectsListeningHistory: Bool { get set } (iOS 26.4+; undefined, and not settable, before) */
  affectsListeningHistory?: boolean;
  /** func insert<S>(_ playableItems: S, position: EntryInsertionPosition) async throws where S.Element: PlayableMusicItem */
  insertItems(
    playableItems: Array<PlayableMusicItem>,
    position: MusicPlayer_Queue_EntryInsertionPosition,
  ): Promise<void>;
  /** func insert<S>(_ entries: S, position: EntryInsertionPosition) async throws where S.Element == Entry */
  insertEntries(
    entries: Array<MusicPlayer_Queue_Entry>,
    position: MusicPlayer_Queue_EntryInsertionPosition,
  ): Promise<void>;
  /** func insert<PlayableMusicItemType>(_ playableItem: PlayableMusicItemType, position: EntryInsertionPosition) async throws */
  insertItem(
    playableItem: PlayableMusicItem,
    position: MusicPlayer_Queue_EntryInsertionPosition,
  ): Promise<void>;
  /** func insert(_ entry: Entry, position: EntryInsertionPosition) async throws */
  insertEntry(
    entry: MusicPlayer_Queue_Entry,
    position: MusicPlayer_Queue_EntryInsertionPosition,
  ): Promise<void>;
  /** var objectWillChange: AnyPublisher<Void, Never> { get } */
  readonly objectWillChange: AnyPublisher_Void_Never;
}

/**
 * class ApplicationMusicPlayer.Queue: MusicPlayer.Queue
 * @availability iOS 15.0+
 */
export interface ApplicationMusicPlayer_Queue extends MusicPlayer_Queue {
  /** var entries: ApplicationMusicPlayer.Queue.Entries { get set } (a RangeReplaceableCollection of Entry) */
  entries: Array<MusicPlayer_Queue_Entry>;
}

/** The initializers of class MusicPlayer.Queue (its required inits). */
export interface MusicPlayer_Queue_Static extends HybridObject<{ ios: "swift" }> {
  /** init<S>(for playableItems: S, startingAt startPlayableItem: S.Element? = nil) */
  initFor(
    playableItems: Array<PlayableMusicItem>,
    startingAt?: PlayableMusicItem,
  ): MusicPlayer_Queue;
  /** init<S>(_ entries: S, startingAt startEntry: S.Element? = nil) where S.Element == Entry */
  init_(
    entries: Array<MusicPlayer_Queue_Entry>,
    startingAt?: MusicPlayer_Queue_Entry,
  ): MusicPlayer_Queue;
  /** init(album: Album, startingAt startTrack: Track) (iOS 16.4+) */
  initAlbum(album: Album, startingAt: Track): MusicPlayer_Queue;
  /** init(playlist: Playlist, startingAt startPlaylistEntry: Playlist.Entry) (iOS 16.4+) */
  initPlaylist(playlist: Playlist, startingAt: Playlist_Entry): MusicPlayer_Queue;
}

/** The initializers of class ApplicationMusicPlayer.Queue (its required inits). */
export interface ApplicationMusicPlayer_Queue_Static extends HybridObject<{ ios: "swift" }> {
  /** init<S>(for playableItems: S, startingAt startPlayableItem: S.Element? = nil) */
  initFor(
    playableItems: Array<PlayableMusicItem>,
    startingAt?: PlayableMusicItem,
  ): ApplicationMusicPlayer_Queue;
  /** init<S>(_ entries: S, startingAt startEntry: S.Element? = nil) where S.Element == Entry */
  init_(
    entries: Array<MusicPlayer_Queue_Entry>,
    startingAt?: MusicPlayer_Queue_Entry,
  ): ApplicationMusicPlayer_Queue;
  /** init(album: Album, startingAt startTrack: Track) (iOS 16.4+) */
  initAlbum(album: Album, startingAt: Track): ApplicationMusicPlayer_Queue;
  /** init(playlist: Playlist, startingAt startPlaylistEntry: Playlist.Entry) (iOS 16.4+) */
  initPlaylist(playlist: Playlist, startingAt: Playlist_Entry): ApplicationMusicPlayer_Queue;
}

/** enum MusicPlayer.Transition: its case names, and "unknown" for Swift's `@unknown default`. */
export type MusicPlayer_Transition_Case = "none" | "crossfade" | "unknown";

/**
 * struct MusicPlayer.Transition.CrossfadeOptions
 * @availability iOS 18.0+
 */
export interface MusicPlayer_Transition_CrossfadeOptions extends HybridObject<{ ios: "swift" }> {
  /** var description: String { get } */
  readonly description: string;
}

/**
 * enum MusicPlayer.Transition. The associated value is read through the property named after
 * the case.
 * @availability iOS 18.0+
 */
export interface MusicPlayer_Transition extends HybridObject<{ ios: "swift" }> {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: MusicPlayer_Transition_Case;
  /** case crossfade(options: CrossfadeOptions) */
  readonly crossfade?: MusicPlayer_Transition_CrossfadeOptions;
  /** var description: String { get } */
  readonly description: string;
}

/** The static members of enum MusicPlayer.Transition (undefined before iOS 18.0). */
export interface MusicPlayer_Transition_Static extends HybridObject<{ ios: "swift" }> {
  /** case none */
  readonly none?: MusicPlayer_Transition;
  /** static let crossfade: MusicPlayer.Transition */
  readonly crossfade?: MusicPlayer_Transition;
  /** case crossfade(options: CrossfadeOptions) */
  crossfadeOptions(
    options: MusicPlayer_Transition_CrossfadeOptions,
  ): MusicPlayer_Transition | undefined;
  /** static func crossfade(duration: TimeInterval?) -> MusicPlayer.Transition */
  crossfadeDuration(duration?: number): MusicPlayer_Transition | undefined;
  /** MusicPlayer.Transition.CrossfadeOptions.init(duration: TimeInterval? = nil) */
  crossfadeOptions_init(duration?: number): MusicPlayer_Transition_CrossfadeOptions | undefined;
}

/**
 * class MusicPlayer
 * @availability iOS 15.0+
 */
export interface MusicPlayer extends HybridObject<{ ios: "swift" }> {
  /** final let state: MusicPlayer.State */
  readonly state: MusicPlayer_State;
  /** var isPreparedToPlay: Bool { get } */
  readonly isPreparedToPlay: boolean;
  /** var playbackTime: TimeInterval { get set } */
  playbackTime: number;
  /** func prepareToPlay() async throws */
  prepareToPlay(): Promise<void>;
  /** func play() async throws */
  play(): Promise<void>;
  /** func pause() */
  pause(): void;
  /** func stop() */
  stop(): void;
  /** func beginSeekingForward() */
  beginSeekingForward(): void;
  /** func beginSeekingBackward() */
  beginSeekingBackward(): void;
  /** func endSeeking() */
  endSeeking(): void;
  /** func skipToNextEntry() async throws */
  skipToNextEntry(): Promise<void>;
  /** func restartCurrentEntry() */
  restartCurrentEntry(): void;
  /** func skipToPreviousEntry() async throws */
  skipToPreviousEntry(): Promise<void>;
}

/**
 * class ApplicationMusicPlayer: MusicPlayer
 * @availability iOS 15.0+
 */
export interface ApplicationMusicPlayer extends MusicPlayer {
  /** var queue: ApplicationMusicPlayer.Queue { get set } */
  queue: ApplicationMusicPlayer_Queue;
  /** var transition: MusicPlayer.Transition { get set } (iOS 18.0+; undefined, and not settable, before) */
  transition?: MusicPlayer_Transition;
}

/**
 * class SystemMusicPlayer: MusicPlayer
 * @availability iOS 15.0+
 */
export interface SystemMusicPlayer extends MusicPlayer {
  /** var queue: MusicPlayer.Queue { get set } */
  queue: MusicPlayer_Queue;
}

/** The static members of class ApplicationMusicPlayer. */
export interface ApplicationMusicPlayer_Static extends HybridObject<{ ios: "swift" }> {
  /** static let shared: ApplicationMusicPlayer */
  readonly shared: ApplicationMusicPlayer;
}

/** The static members of class SystemMusicPlayer. */
export interface SystemMusicPlayer_Static extends HybridObject<{ ios: "swift" }> {
  /** static let shared: SystemMusicPlayer */
  readonly shared: SystemMusicPlayer;
}
