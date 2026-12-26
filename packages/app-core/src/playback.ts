import { createTaggedError, matchError } from "errore";
import type { MusicKitSetupError } from "./musickit-errors.ts";
import type { AppleArtwork, AppleSong, PostView } from "./types.ts";

export { MusicKitRequestError, MusicKitSetupError } from "./musickit-errors.ts";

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

export class GestureRequiredError extends createTaggedError({
  name: "GestureRequiredError",
  message: "ユーザー操作なしの再生をブラウザが拒んだ",
}) {}

export class FullPlaybackError extends createTaggedError({
  name: "FullPlaybackError",
  message: "MusicKit でフル再生できなかった",
}) {}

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

export type ReelColors = { pop: string; ink: string };

export const FALLBACK_COLORS: ReelColors = { pop: "#2b2b33", ink: "#ffffff" };

const HEX = /^[0-9a-f]{6}$/i;

function toColors(artwork: AppleArtwork | undefined): ReelColors {
  const bg = artwork?.bgColor;
  const text = artwork?.textColor1;
  if (!bg || !text || !HEX.test(bg) || !HEX.test(text)) {
    return FALLBACK_COLORS;
  }
  return { pop: `#${bg}`, ink: `#${text}` };
}

export type ReelPost = {
  id: string;
  content: string;
  authorName: string;
  likeCount: number;
  likedByMe: boolean;
  song: { title: string; artistName: string; artworkUrl: string; url: string | null };
  previewUrl: string | null;
  colors: ReelColors;
};

export type ReelSession = {
  postId: string;
  posts: Array<ReelPost>;
  start: number;
};

export function toReelPosts(
  posts: ReadonlyArray<PostView>,
  lookupCatalogSong: (post: PostView) => AppleSong | undefined,
): Array<ReelPost> {
  return posts.flatMap((post) => {
    const song = post.song;
    if (!song?.artworkUrl) {
      return [];
    }
    const catalog = lookupCatalogSong(post);
    return [
      {
        id: post.id,
        content: post.content,
        authorName: post.author.name,
        likeCount: post.likeCount,
        likedByMe: post.likedByMe,
        song: {
          title: song.title ?? catalog?.attributes.name ?? "（曲名なし）",
          artistName: song.artistName ?? catalog?.attributes.artistName ?? "",
          artworkUrl: song.artworkUrl,
          url: song.url,
        },
        previewUrl: catalog?.attributes.previews?.[0]?.url ?? null,
        colors: toColors(catalog?.attributes.artwork),
      },
    ];
  });
}
