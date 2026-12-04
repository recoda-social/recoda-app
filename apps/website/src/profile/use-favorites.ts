import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FAVORITE_LIMIT } from "db/constants";
import { useAppToast } from "#/shell/AppToasts";
import type { AppleArtist, AppleSong } from "#/lib/musickit";
import {
  profileQuery,
  replaceFavoriteArtistsMutation,
  replaceFavoriteSongsMutation,
} from "#/lib/profile";
import { fromMutateAsync } from "#/lib/query";
import type {
  FavoriteArtistItem,
  FavoriteDecoration,
  FavoriteSongItem,
  ReplaceFavoriteArtistInput,
  ReplaceFavoriteSongInput,
} from "#/lib/profile";
import type { AppQueryError } from "#/lib/query";

function toSongInputs(items: Array<FavoriteSongItem>): Array<ReplaceFavoriteSongInput> {
  return items.map((item) => ({
    songId: item.song.appleSongId,
    isrc: item.song.isrc,
    comment: item.comment,
    emoji: item.emoji,
    color: item.color,
  }));
}

function toArtistInputs(items: Array<FavoriteArtistItem>): Array<ReplaceFavoriteArtistInput> {
  return items.map((item) => ({
    artistId: item.artist.id,
    comment: item.comment,
    emoji: item.emoji,
    color: item.color,
  }));
}

function moveItem<T>(items: Array<T>, index: number, direction: -1 | 1): Array<T> | null {
  const target = index + direction;
  if (target < 0 || target >= items.length) {
    return null;
  }
  const next = items.slice();
  const [moved] = next.splice(index, 1);
  if (!moved) {
    return null;
  }
  next.splice(target, 0, moved);
  return next;
}

// 好きな曲の追加・更新・削除・並べ替えを、一覧をまるごと置き換える API で保存する hook である。
export function useFavoriteSongs(publicId: string, favoriteSongs: Array<FavoriteSongItem>) {
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();
  const profileKey = profileQuery(publicId).queryKey;

  const saveSongsMutation = useMutation({
    ...replaceFavoriteSongsMutation,
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData(profileKey, updatedProfile);
    },
    onError: (error) => {
      toaster.error(error.message);
    },
  });

  const addFavoriteSong = async (
    song: AppleSong,
    decoration: FavoriteDecoration,
  ): Promise<AppQueryError | undefined> => {
    const isrc = song.attributes.isrc;
    if (!isrc) {
      toaster.error("この曲は登録できません");
      return undefined;
    }
    if (favoriteSongs.length >= FAVORITE_LIMIT) {
      toaster.error(`好きな曲は最大 ${FAVORITE_LIMIT} 件までです`);
      return undefined;
    }
    if (favoriteSongs.some((item) => item.song.isrc.toUpperCase() === isrc.toUpperCase())) {
      toaster.error("この曲はすでに登録されています");
      return undefined;
    }
    const next: Array<ReplaceFavoriteSongInput> = [
      ...toSongInputs(favoriteSongs),
      {
        songId: song.id,
        isrc,
        comment: decoration.comment,
        emoji: decoration.emoji,
        color: decoration.color,
      },
    ];
    const saved = await fromMutateAsync(saveSongsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success(`「${song.attributes.name}」を好きな曲に追加しました`);
  };

  const updateFavoriteSong = async (
    isrc: string,
    decoration: FavoriteDecoration,
  ): Promise<AppQueryError | undefined> => {
    const next = toSongInputs(favoriteSongs).map((item) =>
      item.isrc === isrc
        ? { ...item, comment: decoration.comment, emoji: decoration.emoji, color: decoration.color }
        : item,
    );
    const saved = await fromMutateAsync(saveSongsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success("好きな曲のメモを更新しました");
  };

  const removeFavoriteSong = async (isrc: string): Promise<AppQueryError | undefined> => {
    const next = toSongInputs(favoriteSongs).filter((item) => item.isrc !== isrc);
    const saved = await fromMutateAsync(saveSongsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success("好きな曲から削除しました");
  };

  const moveFavoriteSong = async (
    index: number,
    direction: -1 | 1,
  ): Promise<AppQueryError | undefined> => {
    const reordered = moveItem(favoriteSongs, index, direction);
    if (!reordered) {
      return undefined;
    }
    const saved = await fromMutateAsync(saveSongsMutation.mutateAsync(toSongInputs(reordered)));
    if (saved instanceof Error) {
      return saved;
    }
  };

  return {
    isSavingSongs: saveSongsMutation.isPending,
    addFavoriteSong,
    updateFavoriteSong,
    removeFavoriteSong,
    moveFavoriteSong,
  };
}

// 好きなアーティストの追加・更新・削除・並べ替えを、一覧をまるごと置き換える API で保存する hook である。
export function useFavoriteArtists(publicId: string, favoriteArtists: Array<FavoriteArtistItem>) {
  const queryClient = useQueryClient();
  const { actions: toaster } = useAppToast();
  const profileKey = profileQuery(publicId).queryKey;

  const saveArtistsMutation = useMutation({
    ...replaceFavoriteArtistsMutation,
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData(profileKey, updatedProfile);
    },
    onError: (error) => {
      toaster.error(error.message);
    },
  });

  const addFavoriteArtist = async (
    artist: AppleArtist,
    decoration: FavoriteDecoration,
  ): Promise<AppQueryError | undefined> => {
    if (favoriteArtists.length >= FAVORITE_LIMIT) {
      toaster.error(`好きなアーティストは最大 ${FAVORITE_LIMIT} 件までです`);
      return undefined;
    }
    if (favoriteArtists.some((item) => item.artist.id === artist.id)) {
      toaster.error("このアーティストはすでに登録されています");
      return undefined;
    }
    const next: Array<ReplaceFavoriteArtistInput> = [
      ...toArtistInputs(favoriteArtists),
      {
        artistId: artist.id,
        comment: decoration.comment,
        emoji: decoration.emoji,
        color: decoration.color,
      },
    ];
    const saved = await fromMutateAsync(saveArtistsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success(`「${artist.attributes.name}」を好きなアーティストに追加しました`);
  };

  const updateFavoriteArtist = async (
    artistId: string,
    decoration: FavoriteDecoration,
  ): Promise<AppQueryError | undefined> => {
    const next = toArtistInputs(favoriteArtists).map((item) =>
      item.artistId === artistId
        ? { ...item, comment: decoration.comment, emoji: decoration.emoji, color: decoration.color }
        : item,
    );
    const saved = await fromMutateAsync(saveArtistsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success("好きなアーティストのメモを更新しました");
  };

  const removeFavoriteArtist = async (artistId: string): Promise<AppQueryError | undefined> => {
    const next = toArtistInputs(favoriteArtists).filter((item) => item.artistId !== artistId);
    const saved = await fromMutateAsync(saveArtistsMutation.mutateAsync(next));
    if (saved instanceof Error) {
      return saved;
    }
    toaster.success("好きなアーティストから削除しました");
  };

  const moveFavoriteArtist = async (
    index: number,
    direction: -1 | 1,
  ): Promise<AppQueryError | undefined> => {
    const reordered = moveItem(favoriteArtists, index, direction);
    if (!reordered) {
      return undefined;
    }
    const saved = await fromMutateAsync(saveArtistsMutation.mutateAsync(toArtistInputs(reordered)));
    if (saved instanceof Error) {
      return saved;
    }
  };

  return {
    isSavingArtists: saveArtistsMutation.isPending,
    addFavoriteArtist,
    updateFavoriteArtist,
    removeFavoriteArtist,
    moveFavoriteArtist,
  };
}
