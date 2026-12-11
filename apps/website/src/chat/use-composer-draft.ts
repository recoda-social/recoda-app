import { useState } from "react";
import type { RefObject } from "react";
import type { AppleSong } from "#/lib/musickit";
import type { SongSearchTrigger } from "./ChatContext";
import { normalizeSongTriggerDraft, parseSongTrigger } from "./song-trigger";

export { normalizeSongTriggerDraft, parseSongTrigger } from "./song-trigger";

// 入力中の下書きと選んだ曲、曲検索を閉じたかどうかを持ち、それらを書き換える操作をまとめる。
export function useComposerDraft(textareaRef: RefObject<HTMLTextAreaElement | null>) {
  const [selectedSong, setSelectedSong] = useState<AppleSong | null>(null);
  const [draft, setDraft] = useState("");
  const [searchDismissed, setSearchDismissed] = useState(false);

  // 曲検索の文字列を整えて下書きにする。空白を消したときは、カーソルを消した分だけ前へずらす。
  const setSearchDraft = (value: string) => {
    const next = normalizeSongTriggerDraft(value);
    setDraft(next);
    if (next === value) {
      return;
    }
    const el = textareaRef.current;
    if (!el || document.activeElement !== el) {
      return;
    }
    const caret = normalizeSongTriggerDraft(value.slice(0, el.selectionStart)).length;
    requestAnimationFrame(() => {
      el.setSelectionRange(caret, caret);
    });
  };

  const updateDraft = (value: string) => {
    // 曲が未選択のまま通常の文字が入力された場合も、自動で @ 検索モードに入れる。
    if (!selectedSong && value !== "" && !parseSongTrigger(value)) {
      setSearchDraft(`@${value}`);
      setSearchDismissed(false);
      return;
    }
    setSearchDraft(value);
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
    const nextValue = normalizeSongTriggerDraft(
      draft.startsWith("@") || draft.startsWith("/")
        ? `${trigger}${draft.slice(1)}`
        : `${trigger}${draft}`,
    );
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
