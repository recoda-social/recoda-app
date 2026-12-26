import type { HybridObject } from "react-native-nitro-modules";

/**
 * struct Genre
 * @availability iOS 15.0+
 */
export interface Genre extends HybridObject<{ ios: "swift" }> {
  /** let id: MusicItemID */
  readonly id: string;
  /** var name: String { get } */
  readonly name_: string;
  /** var parent: Genre? { get } */
  readonly parent?: Genre;
  /** var libraryAddedDate: Date? { get } */
  readonly libraryAddedDate?: Date;
  /** var description: String { get } */
  readonly description: string;
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct Genre. */
export interface Genre_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): Genre;
}
