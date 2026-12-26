import { createTaggedError } from "errore";

/** A Swift `throws` member of MusicKit failed. `domain` and `code` are the NSError's, or the MusicKit error enum and its case. */
export class MusicKitError extends createTaggedError({
  name: "MusicKitError",
  message: "MusicKit の呼び出しが失敗しました（$domain#$code）",
}) {}

/** MusicKit is missing from this build: an Android build, or an iOS binary built before the module. */
export class MusicKitUnavailableError extends createTaggedError({
  name: "MusicKitUnavailableError",
  message: "この端末では MusicKit を使えません",
}) {}

const CODED_MESSAGE = /^(?<domain>[^#\s]+)#(?<code>[^:]+): (?<detail>[\s\S]*)$/;

/** Turns a rejection from the native side ("<domain>#<code>: <message>", docs/adr/0032) into a MusicKitError. */
export function toMusicKitError(cause: unknown): MusicKitError {
  const message = cause instanceof Error ? cause.message.trim() : String(cause);
  // Nitro prefixes a synchronous throw with "<Hybrid>.<method>(...): ", so match from the last coded part.
  const start = message.search(/[^\s:]+#[^:]+: /);
  const groups = CODED_MESSAGE.exec(start === -1 ? "" : message.slice(start))?.groups;
  return new MusicKitError({
    domain: groups?.domain ?? "unknown",
    code: groups?.code ?? "unknown",
    cause,
  });
}
