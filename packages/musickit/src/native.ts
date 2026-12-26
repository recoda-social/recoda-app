import { tryFn } from "errore";
import { NitroModules } from "react-native-nitro-modules";
import type { HybridObject } from "react-native-nitro-modules";
import { MusicKitUnavailableError, toMusicKitError } from "./errors.ts";
import type { MusicKitError } from "./errors.ts";

/**
 * The key under which a facade object keeps the Nitro object it wraps. It is not exported
 * from the package, so only this package reads it (for example, to pass a Song back to a player).
 */
export const NATIVE = Symbol("NitroMusicKit.native");

/** The key of a Decodable type's `init(from:)`, which `JSONDecoder.decode` calls. Not exported from the package. */
export const DECODE = Symbol("NitroMusicKit.decode");

/** The key of an Encodable value's `encode(to:)`, which `JSONEncoder.encode` calls. Not exported from the package. */
export const ENCODE = Symbol("NitroMusicKit.encode");

/**
 * Returns a lazily created hybrid object that holds a Swift type's static members.
 * MusicKit is iOS only, so a build without the module gets MusicKitUnavailableError.
 */
export function staticMembers<T extends HybridObject<{ ios: "swift" }>>(
  name: string,
): () => T | MusicKitUnavailableError {
  let instance: T | undefined;
  return () => {
    if (instance) {
      return instance;
    }
    if (!NitroModules.hasHybridObject(name)) {
      return new MusicKitUnavailableError();
    }
    instance = NitroModules.createHybridObject<T>(name);
    return instance;
  };
}

/** A string with its literal type kept, for a `$type` (`literal("Track")` has type "Track"). */
export function literal<const Value extends string>(value: Value): Value {
  return value;
}

/** Calls a synchronous Swift `throws` member and returns its failure as a MusicKitError. */
export function callThrowing<T>(call: () => T): T | MusicKitError {
  return tryFn({ try: call, catch: toMusicKitError });
}
