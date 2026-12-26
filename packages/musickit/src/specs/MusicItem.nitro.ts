import type { HybridObject } from "react-native-nitro-modules";

/**
 * enum ContentRating
 * @availability iOS 15.0+
 */
export type ContentRating = "clean" | "explicit";

/**
 * enum AudioVariant
 * @availability iOS 16.0+
 */
export type AudioVariant =
  | "dolbyAtmos"
  | "dolbyAudio"
  | "lossless"
  | "highResolutionLossless"
  | "lossyStereo"
  | "spatialAudio";

/**
 * enum MusicPropertySource
 * @availability iOS 16.0+
 */
export type MusicPropertySource = "catalog" | "library";

/**
 * struct EditorialNotes
 * @availability iOS 15.0+
 */
export interface EditorialNotes {
  /** let short: String? (named short_ because short is a C++ keyword) */
  short_?: string;
  /** let standard: String? */
  standard?: string;
  /** let name: String? */
  name?: string;
  /** let tagline: String? */
  tagline?: string;
}

/**
 * struct Artwork
 * @availability iOS 15.0+
 */
export interface Artwork extends HybridObject<{ ios: "swift" }> {
  /** let maximumWidth: Int */
  readonly maximumWidth: number;
  /** let maximumHeight: Int */
  readonly maximumHeight: number;
  /** let alternateText: String? */
  readonly alternateText?: string;
  /** let backgroundColor: CGColor? (as "#RRGGBB" or "#RRGGBBAA") */
  readonly backgroundColor?: string;
  /** let primaryTextColor: CGColor? */
  readonly primaryTextColor?: string;
  /** let secondaryTextColor: CGColor? */
  readonly secondaryTextColor?: string;
  /** let tertiaryTextColor: CGColor? */
  readonly tertiaryTextColor?: string;
  /** let quaternaryTextColor: CGColor? */
  readonly quaternaryTextColor?: string;
  /** func url(width: Int, height: Int) -> URL? */
  url(width: number, height: number): string | undefined;
}

/**
 * struct PreviewAsset
 * @availability iOS 15.0+
 */
export interface PreviewAsset {
  /** let artwork: Artwork? */
  artwork?: Artwork;
  /** let url: URL? */
  url?: string;
  /** let hlsURL: URL? */
  hlsURL?: string;
}
