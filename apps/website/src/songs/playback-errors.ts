import { createTaggedError, matchError } from "errore";
import type { MusicKitSetupError } from "#/lib/musickit-errors";

// 再生の失敗。preview-player の state.error に、文言ではなくこの Error の値として持つ。
// 画面に出す文言は describePlaybackError で、失敗の種類ごとに決める。

export class PreviewUnavailableError extends createTaggedError({
  name: "PreviewUnavailableError",
  message: "曲 $songId には試聴の URL がない",
}) {}

export class PreviewPlaybackError extends createTaggedError({
  name: "PreviewPlaybackError",
  message: "試聴の audio を再生できなかった",
}) {}

export class AppleMusicAuthorizeError extends createTaggedError({
  name: "AppleMusicAuthorizeError",
  message: "MusicKit の authorize() が失敗した",
}) {}

export class AppleMusicUnauthorizeError extends createTaggedError({
  name: "AppleMusicUnauthorizeError",
  message: "MusicKit の unauthorize() が失敗した",
}) {}

/** ユーザー操作なしの再生を、ブラウザが拒んだ。 */
export class GestureRequiredError extends createTaggedError({
  name: "GestureRequiredError",
  message: "ユーザー操作なしの再生をブラウザが拒んだ",
}) {}

/** キューの設定・再生・再生中の失敗。多くは Apple Music の有料プランに入っていないため。 */
export class FullPlaybackError extends createTaggedError({
  name: "FullPlaybackError",
  message: "MusicKit でフル再生できなかった",
}) {}

/** キューに入れても、再生できる曲がなかった。 */
export class NotInCatalogError extends createTaggedError({
  name: "NotInCatalogError",
  message: "曲 $songId は Apple Music のカタログで再生できない",
}) {}

export type PlaybackError =
  | PreviewUnavailableError
  | PreviewPlaybackError
  | AppleMusicAuthorizeError
  | AppleMusicUnauthorizeError
  | GestureRequiredError
  | FullPlaybackError
  | NotInCatalogError
  | MusicKitSetupError;

/** 再生の失敗を、画面に出す文言にする。失敗の種類を足したときに、ここで文言の付け忘れが型エラーになる。 */
export function describePlaybackError(error: PlaybackError): string {
  return matchError(error, {
    PreviewUnavailableError: () => "この曲には試聴がありません",
    PreviewPlaybackError: () => "試聴を再生できませんでした",
    AppleMusicAuthorizeError: () => "Apple Music と連携できませんでした",
    AppleMusicUnauthorizeError: () => "Apple Music の連携を解除できませんでした",
    GestureRequiredError: () => "再生ボタンを押してフル再生を開始してください",
    FullPlaybackError: () =>
      "フル再生できませんでした。Apple Music の有料プランに加入しているかご確認ください",
    NotInCatalogError: () => "この曲は Apple Music でフル再生できませんでした",
    MusicKitSetupError: () => "Apple Music を使う準備ができませんでした",
    Error: (unknownError) => unknownError.message,
  });
}
