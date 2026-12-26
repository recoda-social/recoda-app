import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";
import { MusicItemCollection } from "./MusicItemCollection.ts";
import type { NativeCollection } from "./MusicItemCollection.ts";
import { Album, Genre, MusicVideo, Playlist, Song } from "./MusicItems.ts";
import { callThrowing, NATIVE, staticMembers } from "./native.ts";
import type {
  MusicCatalogChartKind,
  MusicCatalogChartRequestable_Type,
  MusicCatalogChartsRequest as MusicCatalogChartsRequestSpec,
  MusicCatalogChartsRequest_Static,
  MusicCatalogChartsResponse as MusicCatalogChartsResponseSpec,
} from "./specs/MusicCatalogChart.nitro.ts";

export type { MusicCatalogChartKind } from "./specs/MusicCatalogChart.nitro.ts";

const requestStatics = staticMembers<MusicCatalogChartsRequest_Static>(
  "MusicCatalogChartsRequest_Static",
);

/**
 * A type conforming to MusicCatalogChartRequestable, passed as the type itself.
 * @availability iOS 16.0+
 */
export type MusicCatalogChartRequestable =
  | typeof Album
  | typeof MusicVideo
  | typeof Playlist
  | typeof Song;

const CHART_TYPES: Record<MusicCatalogChartRequestable_Type, MusicCatalogChartRequestable> = {
  Album,
  MusicVideo,
  Playlist,
  Song,
};

/** What every `MusicCatalogChart_<Item>` spec has, whatever its item type. */
type NativeChart<Native> = {
  readonly id: string;
  readonly kind?: MusicCatalogChartKind;
  readonly title: string;
  readonly items: NativeCollection<Native>;
  readonly description: string;
};

/**
 * struct MusicCatalogChart<MusicItemType>
 * @availability iOS 16.0+
 */
export class MusicCatalogChart<MusicItemType> {
  static readonly $type = "MusicCatalogChart";
  readonly $type = "MusicCatalogChart";
  readonly #native: NativeChart<unknown>;
  readonly #items: () => MusicItemCollection<MusicItemType>;

  private constructor(
    native: NativeChart<unknown>,
    items: () => MusicItemCollection<MusicItemType>,
  ) {
    this.#native = native;
    this.#items = items;
  }

  /** Wraps a native chart; each item is wrapped with `wrapItem`. */
  static of<Item, Native>(
    native: NativeChart<Native>,
    wrapItem: (native: Native) => Item,
  ): MusicCatalogChart<Item> {
    return new MusicCatalogChart<Item>(native, () =>
      MusicItemCollection.of(native.items, wrapItem),
    );
  }

  /** let id: String */
  get id(): string {
    return this.#native.id;
  }

  /** let kind: MusicCatalogChartKind (undefined for a kind added after this module) */
  get kind(): MusicCatalogChartKind | undefined {
    return this.#native.kind;
  }

  /** let title: String */
  get title(): string {
    return this.#native.title;
  }

  /** let items: MusicItemCollection<MusicItemType> */
  get items(): MusicItemCollection<MusicItemType> {
    return this.#items();
  }

  /** var description: String { get } */
  get description(): string {
    return this.#native.description;
  }
}

/**
 * struct MusicCatalogChartsResponse
 * @availability iOS 16.0+
 */
export class MusicCatalogChartsResponse {
  static readonly $type = "MusicCatalogChartsResponse";
  readonly $type = "MusicCatalogChartsResponse";
  readonly [NATIVE]: MusicCatalogChartsResponseSpec;

  constructor(native: MusicCatalogChartsResponseSpec) {
    this[NATIVE] = native;
  }

  /** let albumCharts: [MusicCatalogChart<Album>] */
  get albumCharts(): Array<MusicCatalogChart<Album>> {
    return this[NATIVE].albumCharts.map((chart) =>
      MusicCatalogChart.of(chart, (native) => new Album(native)),
    );
  }

  /** let musicVideoCharts: [MusicCatalogChart<MusicVideo>] */
  get musicVideoCharts(): Array<MusicCatalogChart<MusicVideo>> {
    return this[NATIVE].musicVideoCharts.map((chart) =>
      MusicCatalogChart.of(chart, (native) => new MusicVideo(native)),
    );
  }

  /** let playlistCharts: [MusicCatalogChart<Playlist>] */
  get playlistCharts(): Array<MusicCatalogChart<Playlist>> {
    return this[NATIVE].playlistCharts.map((chart) =>
      MusicCatalogChart.of(chart, (native) => new Playlist(native)),
    );
  }

  /** let songCharts: [MusicCatalogChart<Song>] */
  get songCharts(): Array<MusicCatalogChart<Song>> {
    return this[NATIVE].songCharts.map((chart) =>
      MusicCatalogChart.of(chart, (native) => new Song(native)),
    );
  }

  /** var description: String { get } */
  get description(): string {
    return this[NATIVE].description;
  }
}

/**
 * struct MusicCatalogChartsRequest
 * @availability iOS 16.0+
 */
export class MusicCatalogChartsRequest {
  static readonly $type = "MusicCatalogChartsRequest";
  readonly $type = "MusicCatalogChartsRequest";
  readonly [NATIVE]: MusicCatalogChartsRequestSpec;

  private constructor(native: MusicCatalogChartsRequestSpec) {
    this[NATIVE] = native;
  }

  /** init(genre: Genre? = nil, kinds: [MusicCatalogChartKind] = [.mostPlayed], types: [any MusicCatalogChartRequestable.Type]) */
  static init(arguments_: {
    genre?: Genre;
    kinds?: ReadonlyArray<MusicCatalogChartKind>;
    types: ReadonlyArray<MusicCatalogChartRequestable>;
  }): MusicCatalogChartsRequest | MusicKitError | MusicKitUnavailableError {
    const members = requestStatics();
    if (members instanceof MusicKitUnavailableError) {
      return members;
    }
    const { genre, kinds = ["mostPlayed"], types } = arguments_;
    return callThrowing(
      () =>
        new MusicCatalogChartsRequest(
          members.init_(
            genre?.[NATIVE],
            [...kinds],
            types.map((type) => type.$type),
          ),
        ),
    );
  }

  /** var genre: Genre? { get } */
  get genre(): Genre | undefined {
    const native = this[NATIVE].genre;
    return native === undefined ? undefined : new Genre(native);
  }

  /** var kinds: [MusicCatalogChartKind] { get } */
  get kinds(): Array<MusicCatalogChartKind> {
    return this[NATIVE].kinds;
  }

  /** var types: [any MusicCatalogChartRequestable.Type] { get } */
  get types(): Array<MusicCatalogChartRequestable> {
    return this[NATIVE].types.map((type) => CHART_TYPES[type]);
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

  /** func response() async throws -> MusicCatalogChartsResponse */
  response(): Promise<MusicCatalogChartsResponse | MusicKitError> {
    return this[NATIVE]
      .response()
      .then((native) => new MusicCatalogChartsResponse(native), toMusicKitError);
  }
}
