import type { HybridObject } from "react-native-nitro-modules";
import type {
  MusicItemCollection_MusicVideo,
  MusicItemCollection_RecentlyPlayedMusicItem,
  MusicItemCollection_Song,
  MusicItemCollection_Station,
  MusicItemCollection_Track,
} from "./MusicItemCollection.nitro.ts";

/** A type conforming to MusicRecentlyPlayedRequestable, passed as the type itself (`Song.self`). */
export type MusicRecentlyPlayedRequestable_Type =
  | "MusicVideo"
  | "RecentlyPlayedMusicItem"
  | "Song"
  | "Station"
  | "Track";

/**
 * struct MusicRecentlyPlayedResponse<MusicItemType>. `items` is the property for the request's
 * item type (`songs` for Song); the others are undefined.
 * @availability iOS 16.0+
 */
export interface MusicRecentlyPlayedResponse extends HybridObject<{ ios: "swift" }> {
  /** let items: MusicItemCollection<MusicVideo>, when MusicItemType is MusicVideo */
  readonly musicVideos?: MusicItemCollection_MusicVideo;
  /** let items: MusicItemCollection<RecentlyPlayedMusicItem>, when MusicItemType is RecentlyPlayedMusicItem */
  readonly recentlyPlayedMusicItems?: MusicItemCollection_RecentlyPlayedMusicItem;
  /** let items: MusicItemCollection<Song>, when MusicItemType is Song */
  readonly songs?: MusicItemCollection_Song;
  /** let items: MusicItemCollection<Station>, when MusicItemType is Station */
  readonly stations?: MusicItemCollection_Station;
  /** let items: MusicItemCollection<Track>, when MusicItemType is Track */
  readonly tracks?: MusicItemCollection_Track;
  /** var description: String { get } */
  readonly description: string;
}

/**
 * struct MusicRecentlyPlayedRequest<MusicItemType>, for the item type given to its initializer.
 * @availability iOS 16.0+
 */
export interface MusicRecentlyPlayedRequest extends HybridObject<{ ios: "swift" }> {
  /** var limit: Int? */
  limit?: number;
  /** var offset: Int? */
  offset?: number;
  /** func response() async throws -> MusicRecentlyPlayedResponse<MusicItemType> */
  response(): Promise<MusicRecentlyPlayedResponse>;
}

/** The initializer of struct MusicRecentlyPlayedRequest<MusicItemType>. */
export interface MusicRecentlyPlayedRequest_Static extends HybridObject<{ ios: "swift" }> {
  /** init(), for `MusicRecentlyPlayedRequest<musicItemType>` (named init_ because init is a Swift keyword) */
  init_(musicItemType: MusicRecentlyPlayedRequestable_Type): MusicRecentlyPlayedRequest;
}
