import type { MusicKitError, MusicKitUnavailableError } from "./errors.ts";
import { DECODE, ENCODE } from "./native.ts";

/** A type conforming to Decodable: the music item types, passed as the type itself (`Song`). */
export type Decodable<T> = {
  readonly [DECODE]: (json: string) => T | MusicKitError | MusicKitUnavailableError;
};

/** A value conforming to Encodable: a music item. */
export type Encodable = {
  [ENCODE](): string | MusicKitError;
};

/**
 * class JSONDecoder (Foundation), for the MusicKit types. Data is the JSON text, which JavaScript
 * reads with `JSON.parse`.
 * @availability iOS 15.0+
 */
export class JSONDecoder {
  static readonly $type = "JSONDecoder";
  readonly $type = "JSONDecoder";

  /** func decode<T>(_ type: T.Type, from data: Data) throws -> T where T: Decodable */
  decode<T>(
    type: Decodable<T>,
    arguments_: { from: string },
  ): T | MusicKitError | MusicKitUnavailableError {
    return type[DECODE](arguments_.from);
  }
}

/**
 * class JSONEncoder (Foundation), for the MusicKit types. The Data it returns is the JSON text.
 * @availability iOS 15.0+
 */
export class JSONEncoder {
  static readonly $type = "JSONEncoder";
  readonly $type = "JSONEncoder";

  /** func encode<T>(_ value: T) throws -> Data where T: Encodable */
  encode(value: Encodable): string | MusicKitError {
    return value[ENCODE]();
  }
}
