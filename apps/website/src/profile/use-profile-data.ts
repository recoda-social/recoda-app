import { useInfiniteQuery, useQueries, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { artistTopSongQuery, catalogSongsQuery } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import { authorPostsInfiniteQuery, profileQuery } from "#/lib/profile";

// プロフィール・投稿一覧・好きな曲とアーティスト、それらの曲のカタログ情報を読み込む hook である。
export function useProfileData(publicId: string) {
  const profileRes = useQuery(profileQuery(publicId));
  const postsRes = useInfiniteQuery(authorPostsInfiniteQuery(publicId));

  const posts = useMemo(
    () => postsRes.data?.pages.flatMap((page) => page.posts) ?? [],
    [postsRes.data],
  );
  const favoriteSongs = useMemo(
    () => profileRes.data?.favoriteSongs ?? [],
    [profileRes.data?.favoriteSongs],
  );
  const favoriteArtists = useMemo(
    () => profileRes.data?.favoriteArtists ?? [],
    [profileRes.data?.favoriteArtists],
  );

  const songIds = useMemo(() => {
    const ids: Array<string> = [];
    for (const post of posts) {
      if (post.song?.appleSongId) {
        ids.push(post.song.appleSongId);
      }
    }
    for (const fav of favoriteSongs) {
      if (fav.song.appleSongId) {
        ids.push(fav.song.appleSongId);
      }
    }
    return ids;
  }, [posts, favoriteSongs]);

  const catalogRes = useQuery(catalogSongsQuery(songIds));
  const catalogSongs = useMemo(() => {
    const byId = new Map<string, AppleSong>();
    const byIsrc = new Map<string, AppleSong>();
    for (const song of catalogRes.data ?? []) {
      byId.set(song.id, song);
      if (song.attributes.isrc) {
        byIsrc.set(song.attributes.isrc.toUpperCase(), song);
      }
    }
    return { byId, byIsrc };
  }, [catalogRes.data]);

  // 好きなアーティストの代表曲。アーティストの画像を再生と切り離して出さないよう、試聴できるようにする。
  const artistTopSongs = useQueries({
    queries: favoriteArtists.map((fav) => artistTopSongQuery(fav.artist.id)),
    combine: (results) => {
      const byArtistId = new Map<string, AppleSong>();
      results.forEach((result, i) => {
        const artistId = favoriteArtists[i]?.artist.id;
        if (artistId && result.data) {
          byArtistId.set(artistId, result.data);
        }
      });
      return byArtistId;
    },
  });

  return {
    profileRes,
    postsRes,
    posts,
    favoriteSongs,
    favoriteArtists,
    catalogSongs,
    artistTopSongs,
  };
}
