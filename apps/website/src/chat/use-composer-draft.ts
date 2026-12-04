import { useState } from "react";
import type { RefObject } from "react";
import type { AppleSong } from "#/lib/musickit";
import type { SongSearchTrigger } from "./ChatContext";

export function parseSongTrigger(
  value: string,
): { trigger: SongSearchTrigger; query: string } | null {
  const first = value[0];
  if (first !== "@" && first !== "/") {
    return null;
  }
  const query = value.slice(1);
  if (query.includes("\n") || query.length > 60) {
    return null;
  }
  const spaces = query.match(/ /g)?.length ?? 0;
  if (spaces > 4) {
    return null;
  }
  return { trigger: first, query };
}

// 入力中の下書きと選んだ曲、曲検索を閉じたかどうかを持ち、それらを書き換える操作をまとめる。
export function useComposerDraft(textareaRef: RefObject<HTMLTextAreaElement | null>) {
  const [selectedSong, setSelectedSong] = useState<AppleSong | null>(null);
  const [draft, setDraft] = useState("");
  const [searchDismissed, setSearchDismissed] = useState(false);

  const updateDraft = (value: string) => {
    // 曲が未選択のまま通常の文字が入力された場合も、自動で @ 検索モードに入れる。
    if (!selectedSong && value !== "" && !parseSongTrigger(value)) {
      setDraft(`@${value}`);
      setSearchDismissed(false);
      return;
    }
    setDraft(value);
    if (!parseSongTrigger(value)) {
      setSearchDismissed(false);
    }
  };

  const selectSong = (song: AppleSong) => {
    if (!song.attributes.isrc) {
      return;
    }
    setSelectedSong(song);
    setDraft("");
    setSearchDismissed(false);
    textareaRef.current?.focus();
  };

  const openSongSearch = (trigger: SongSearchTrigger) => {
    setSearchDismissed(false);
    const nextValue =
      draft.startsWith("@") || draft.startsWith("/")
        ? `${trigger}${draft.slice(1)}`
        : `${trigger}${draft}`;
    setDraft(nextValue);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) {
        return;
      }
      el.focus();
      const pos = nextValue.length;
      el.setSelectionRange(pos, pos);
    });
  };

  // 送信したあと、選んだ曲と下書きを空に戻す。
  const resetComposer = () => {
    setSelectedSong(null);
    setDraft("");
  };

  return {
    selectedSong,
    draft,
    searchDismissed,
    updateDraft,
    selectSong,
    clearSong: () => setSelectedSong(null),
    openSongSearch,
    dismissSongSearch: () => setSearchDismissed(true),
    resetComposer,
  };
}
