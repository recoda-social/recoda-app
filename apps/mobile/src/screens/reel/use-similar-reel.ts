import { useQuery } from "@tanstack/react-query";
import type { AppleSong, PostView } from "app-core";
import { toReelPosts } from "app-core/playback";
import type { ReelPost } from "app-core/playback";
import { catalogSongsQuery, similarPostsQuery } from "@/lib/queries.ts";

export type SimilarReel = {
  /** 似た感想。まだ受け取っていなければ空。 */
  posts: ReadonlyArray<PostView>;
  /** リールで見せられる感想（ジャケットがあるもの）。試聴の URL と色は、カタログの曲から入れる。 */
  reelPosts: ReadonlyArray<ReelPost>;
  /** 感想の ID ごとのカタログの曲（Apple Music API の JSON）。フル再生で MusicKit の Song を作るのに使う。 */
  catalogSongs: ReadonlyMap<string, AppleSong>;
  /** 似た感想を、まだ 1 度も受け取らずに読み込んでいる最中か。 */
  isPending: boolean;
  /** カタログの曲（試聴の URL とジャケットの色）を読み込んでいる最中か。 */
  isCatalogPending: boolean;
  error: string | null;
};

/**
 * 投稿 postId に似た感想と、そのリールの中身。チャットとリールの画面で同じクエリを使い、取得を 1 回にする。
 * web の SimilarPostsProvider と同じく、曲の情報は Apple Music の ID で引き、なければ ISRC で引く。
 */
export function useSimilarReel(postId: string): SimilarReel {
  const similar = useQuery({ ...similarPostsQuery(postId, false), enabled: postId.length > 0 });
  const posts = similar.data?.posts ?? [];
  const songIds = posts.flatMap((post) => (post.song?.appleSongId ? [post.song.appleSongId] : []));
  const catalog = useQuery(catalogSongsQuery(songIds));

  const byId = new Map<string, AppleSong>();
  const byIsrc = new Map<string, AppleSong>();
  for (const song of catalog.data ?? []) {
    byId.set(song.id, song);
    if (song.attributes.isrc) {
      byIsrc.set(song.attributes.isrc.toUpperCase(), song);
    }
  }
  const lookup = (post: PostView) =>
    post.song
      ? (byId.get(post.song.appleSongId) ?? byIsrc.get(post.song.isrc.toUpperCase()))
      : undefined;

  const catalogSongs = new Map<string, AppleSong>();
  for (const post of posts) {
    const song = lookup(post);
    if (song) {
      catalogSongs.set(post.id, song);
    }
  }

  return {
    posts,
    reelPosts: toReelPosts(posts, lookup),
    catalogSongs,
    isPending: similar.isPending,
    isCatalogPending: songIds.length > 0 && catalog.isPending,
    error: similar.error?.message ?? null,
  };
}
