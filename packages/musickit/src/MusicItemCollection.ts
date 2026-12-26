import { toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";

/** What every `MusicItemCollection_<Item>` spec has, whatever its item type. */
export type NativeCollection<Native> = {
  readonly title?: string;
  readonly hasNextBatch: boolean;
  readonly description: string;
  nextBatch(limit?: number): Promise<NativeCollection<Native> | undefined>;
  toArray(): Array<Native>;
};

const EMPTY_NATIVE: NativeCollection<never> = {
  hasNextBatch: false,
  description: "MusicItemCollection([])",
  nextBatch: () => Promise.resolve(undefined),
  toArray: () => [],
};

/**
 * struct MusicItemCollection<MusicItemType>: RandomAccessCollection
 * @availability iOS 15.0+
 */
export class MusicItemCollection<MusicItemType> implements Iterable<MusicItemType> {
  readonly $type = "MusicItemCollection";
  readonly #native: NativeCollection<unknown>;
  readonly #nextBatch: (
    limit?: number,
  ) => Promise<MusicItemCollection<MusicItemType> | undefined | MusicKitError>;
  readonly #readItems: () => Array<MusicItemType>;
  #items: Array<MusicItemType> | undefined;

  private constructor(
    native: NativeCollection<unknown>,
    nextBatch: (
      limit?: number,
    ) => Promise<MusicItemCollection<MusicItemType> | undefined | MusicKitError>,
    readItems: () => Array<MusicItemType>,
  ) {
    this.#native = native;
    this.#nextBatch = nextBatch;
    this.#readItems = readItems;
  }

  /** Wraps a native collection; each element is wrapped with `wrapItem`. */
  static of<Item, Native>(
    native: NativeCollection<Native>,
    wrapItem: (native: Native) => Item,
  ): MusicItemCollection<Item> {
    return new MusicItemCollection<Item>(
      native,
      (limit) =>
        native
          .nextBatch(limit)
          .then((next) => next && MusicItemCollection.of(next, wrapItem), toMusicKitError),
      () => native.toArray().map(wrapItem),
    );
  }

  /** init(): an empty collection, for a response whose items the native side left out. */
  static empty<Item>(): MusicItemCollection<Item> {
    return new MusicItemCollection<Item>(
      EMPTY_NATIVE,
      () => Promise.resolve(undefined),
      () => [],
    );
  }

  /** Like `of`, for an optional property. */
  static ofOptional<Item, Native>(
    native: NativeCollection<Native> | undefined,
    wrapItem: (native: Native) => Item,
  ): MusicItemCollection<Item> | undefined {
    return native && MusicItemCollection.of(native, wrapItem);
  }

  #elements(): Array<MusicItemType> {
    // The Swift collection is a value that does not change, so its elements are read once.
    this.#items ??= this.#readItems();
    return this.#items;
  }

  /** var title: String? { get } */
  get title(): string | undefined {
    return this.#native.title;
  }

  /** var hasNextBatch: Bool { get } */
  get hasNextBatch(): boolean {
    return this.#native.hasNextBatch;
  }

  /** var description: String { get } */
  get description(): string {
    return this.#native.description;
  }

  /** var count: Int { get } (Collection) */
  get count(): number {
    return this.#elements().length;
  }

  /** subscript(position: Int) -> MusicItemType. Swift traps out of bounds; this returns undefined. */
  at(position: number): MusicItemType | undefined {
    return this.#elements()[position];
  }

  /** func nextBatch(limit: Int? = nil) async throws -> MusicItemCollection<MusicItemType>? */
  nextBatch(
    arguments_: { limit?: number } = {},
  ): Promise<MusicItemCollection<MusicItemType> | undefined | MusicKitError> {
    return this.#nextBatch(arguments_.limit);
  }

  [Symbol.iterator](): Iterator<MusicItemType> {
    return this.#elements()[Symbol.iterator]();
  }
}
