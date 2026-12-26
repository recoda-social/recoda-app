import type { HybridObject } from "react-native-nitro-modules";

/**
 * struct PlayParameters: opaque, read only through Codable
 * @availability iOS 15.0+
 */
export interface PlayParameters extends HybridObject<{ ios: "swift" }> {
  /** func encode(to encoder: any Encoder) throws, with a JSONEncoder */
  encodeTo(): string;
}

/** The static members of struct PlayParameters. */
export interface PlayParameters_Static extends HybridObject<{ ios: "swift" }> {
  /** init(from decoder: any Decoder) throws, with a JSONDecoder */
  initFrom(json: string): PlayParameters;
}
