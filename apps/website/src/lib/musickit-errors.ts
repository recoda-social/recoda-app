import { createTaggedError } from "errore";

// MusicKit の失敗。lib/query.ts からも読むので、musickit.ts と分けている（循環 import を避ける）。

export class MusicKitSetupError extends createTaggedError({
  name: "MusicKitSetupError",
  message: "Apple Music を使う準備ができませんでした",
}) {}

export class MusicKitRequestError extends createTaggedError({
  name: "MusicKitRequestError",
  message: "Apple Music のカタログを読めませんでした",
}) {}
