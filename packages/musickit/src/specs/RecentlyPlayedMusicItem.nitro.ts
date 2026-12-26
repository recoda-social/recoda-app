import type { HybridObject } from "react-native-nitro-modules";
import type { Album } from "./Album.nitro.ts";
import type { Artwork } from "./MusicItem.nitro.ts";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Playlist } from "./Playlist.nitro.ts";
import type { Station } from "./Station.nitro.ts";

/** enum RecentlyPlayedMusicItem: its case names, and "unknown" for Swift's `@unknown default`. */
export type RecentlyPlayedMusicItem_Case = "album" | "playlist" | "station" | "unknown";

/**
 * enum RecentlyPlayedMusicItem. The associated value is read through the property named after the case.
 * @availability iOS 16.0+
 */
export interface RecentlyPlayedMusicItem extends PlayableMusicItem {
  /** The case (named case_ because case is a Swift keyword) */
  readonly case_: RecentlyPlayedMusicItem_Case;
  /** case album(Album) */
  readonly album?: Album;
  /** case playlist(Playlist) */
  readonly playlist?: Playlist;
  /** case station(Station) */
  readonly station?: Station;
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var title: String { get } */
  readonly title: string;
  /** var subtitle: String? { get } */
  readonly subtitle?: string;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of enum RecentlyPlayedMusicItem. */
export interface RecentlyPlayedMusicItem_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): RecentlyPlayedMusicItem;
}
