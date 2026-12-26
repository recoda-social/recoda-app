import { createTaggedError } from "errore";

/** MusicKit の読み込みや初期化で起きた失敗。 */
export class MusicKitSetupError extends createTaggedError({
  name: "MusicKitSetupError",
  message: "Apple Music を使う準備ができませんでした",
}) {}

/** Apple Music の API へのリクエストが失敗した。 */
export class MusicKitRequestError extends createTaggedError({
  name: "MusicKitRequestError",
  message: "Apple Music のカタログを読めませんでした",
}) {}
