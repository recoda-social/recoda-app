import { NATIVE } from "./native.ts";
import type {
  Artwork as ArtworkSpec,
  EditorialNotes as EditorialNotesSpec,
  PreviewAsset as PreviewAssetSpec,
} from "./specs/MusicItem.nitro.ts";

export type { AudioVariant, ContentRating, MusicPropertySource } from "./specs/MusicItem.nitro.ts";

/**
 * struct MusicItemID (its rawValue)
 * @availability iOS 15.0+
 */
export type MusicItemID = string;

/**
 * struct Artwork
 * @availability iOS 15.0+
 */
export class Artwork {
  readonly $type = "Artwork";
  readonly [NATIVE]: ArtworkSpec;

  /** Wraps a native Artwork. Read artwork from a music item instead of calling this. */
  constructor(native: ArtworkSpec) {
    this[NATIVE] = native;
  }

  /** let maximumWidth: Int */
  get maximumWidth(): number {
    return this[NATIVE].maximumWidth;
  }

  /** let maximumHeight: Int */
  get maximumHeight(): number {
    return this[NATIVE].maximumHeight;
  }

  /** let alternateText: String? */
  get alternateText(): string | undefined {
    return this[NATIVE].alternateText;
  }

  /** let backgroundColor: CGColor?, as "#RRGGBB" or "#RRGGBBAA" */
  get backgroundColor(): string | undefined {
    return this[NATIVE].backgroundColor;
  }

  /** let primaryTextColor: CGColor? */
  get primaryTextColor(): string | undefined {
    return this[NATIVE].primaryTextColor;
  }

  /** let secondaryTextColor: CGColor? */
  get secondaryTextColor(): string | undefined {
    return this[NATIVE].secondaryTextColor;
  }

  /** let tertiaryTextColor: CGColor? */
  get tertiaryTextColor(): string | undefined {
    return this[NATIVE].tertiaryTextColor;
  }

  /** let quaternaryTextColor: CGColor? */
  get quaternaryTextColor(): string | undefined {
    return this[NATIVE].quaternaryTextColor;
  }

  /** func url(width: Int, height: Int) -> URL? */
  url(arguments_: { width: number; height: number }): string | undefined {
    return this[NATIVE].url(arguments_.width, arguments_.height);
  }
}

/**
 * struct PreviewAsset
 * @availability iOS 15.0+
 */
export type PreviewAsset = {
  /** let artwork: Artwork? */
  readonly artwork?: Artwork;
  /** let url: URL? */
  readonly url?: string;
  /** let hlsURL: URL? */
  readonly hlsURL?: string;
};

/**
 * struct EditorialNotes
 * @availability iOS 15.0+
 */
export type EditorialNotes = {
  /** let short: String? */
  readonly short?: string;
  /** let standard: String? */
  readonly standard?: string;
  /** let name: String? */
  readonly name?: string;
  /** let tagline: String? */
  readonly tagline?: string;
};

export function wrapEditorialNotes(
  native: EditorialNotesSpec | undefined,
): EditorialNotes | undefined {
  return (
    native && {
      short: native.short_,
      standard: native.standard,
      name: native.name,
      tagline: native.tagline,
    }
  );
}

export function wrapArtwork(native: ArtworkSpec | undefined): Artwork | undefined {
  return native && new Artwork(native);
}

export function wrapPreviewAssets(
  native: ReadonlyArray<PreviewAssetSpec> | undefined,
): Array<PreviewAsset> | undefined {
  return native?.map((asset) => ({
    artwork: wrapArtwork(asset.artwork),
    url: asset.url,
    hlsURL: asset.hlsURL,
  }));
}
