import type { AppleArtwork, AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";

/** スライドの色。pop は背景、ink は文字とジャケットの縁。 */
export type ReelColors = { pop: string; ink: string };

/** Apple Music がジャケットの色を返さなかったときの色。 */
export const FALLBACK_COLORS: ReelColors = { pop: "#2b2b33", ink: "#ffffff" };

const HEX = /^[0-9a-f]{6}$/i;

/** Apple Music API のジャケットの代表色（# なしの 16 進数）から、背景と文字の色を作る。 */
function toColors(artwork: AppleArtwork | undefined): ReelColors {
  const bg = artwork?.bgColor;
  const text = artwork?.textColor1;
  if (!bg || !text || !HEX.test(bg) || !HEX.test(text)) {
    return FALLBACK_COLORS;
  }
  return { pop: `#${bg}`, ink: `#${text}` };
}

/** リールの 1 枚に載せる感想。 */
export type ReelPost = {
  id: string;
  content: string;
  authorName: string;
  likeCount: number;
  likedByMe: boolean;
  song: { title: string; artistName: string; artworkUrl: string; url: string | null };
  /** 30 秒の試聴音源。カタログに見つからなければ null で、そのスライドでは音を止める */
  previewUrl: string | null;
  /** Apple Music API が返すジャケットの背景色と、その上の文字色 */
  colors: ReelColors;
};

/** リールで見せる 1 回分。postId は、似た感想を探したもとの投稿。 */
export type ReelSession = {
  postId: string;
  posts: Array<ReelPost>;
  /** 何番目の感想から見せ始めるか */
  start: number;
};

/** 似た感想を、リールの形にする。ジャケットのない感想は、リールの主役が描けないので除く。 */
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
