import type { HybridObject } from "react-native-nitro-modules";
import type { PlayableMusicItem } from "./PlayableMusicItem.nitro.ts";
import type { Artwork, ContentRating, EditorialNotes } from "./MusicItem.nitro.ts";

/**
 * struct Station
 * @availability iOS 15.0+
 */
export interface Station extends PlayableMusicItem {
  /** var artwork: Artwork? { get } */
  readonly artwork?: Artwork;
  /** var contentRating: ContentRating? { get } */
  readonly contentRating?: ContentRating;
  /** var duration: TimeInterval? { get } */
  readonly duration?: number;
  /** var editorialNotes: EditorialNotes? { get } */
  readonly editorialNotes?: EditorialNotes;
  /** var episodeNumber: Int? { get } */
  readonly episodeNumber?: number;
  /** var isLive: Bool { get } */
  readonly isLive: boolean;
  /** var name: String { get } */
  readonly name_: string;
  /** var stationProviderName: String? { get } */
  readonly stationProviderName?: string;
  /** var url: URL? { get } */
  readonly url?: string;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Station. */
export interface Station_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Station;
}
