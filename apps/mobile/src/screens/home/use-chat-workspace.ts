import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppleSong, ListeningLogView, Me, PostView } from "app-core";
import {
  normalizeSongTriggerDraft,
  parseSongTrigger,
  pickEmptyHintAngles,
  pickEmptyPlaceholder,
} from "app-core/chat";
import type { PostVisibility } from "db/constants";
import { useEffect, useState } from "react";
import { searchAppleSongs } from "@/lib/apple-music.ts";
import { haptics } from "@/lib/haptics.ts";
import { createPostMutation } from "@/lib/queries.ts";
import { fromMutateAsync, toQueryFn } from "@/lib/query.ts";

/**
 * 投稿と返信の 1 組。似た感想は、組の中で投稿の ID からクエリで読む（web の ExchangeTurn と同じ）。
 * 送信を押した時点で、手元の内容から作った投稿（pending）で組を出し、保存が終わったら返ってきた投稿に差し替える。
 * id は組の印で、差し替えても変えない（リストの行を作り直さない）。
 */
export type MobileChatTurn = {
  id: string;
  post: PostView;
  /** 投稿をまだ保存している最中か。この間は post.id が仮の値なので、似た感想を読まない。 */
  pending: boolean;
};

/** 保存が終わる前に出す、手元の内容から作った投稿。 */
function buildPendingPost(
  id: string,
  song: AppleSong,
  isrc: string,
  content: string,
  visibility: PostVisibility,
  currentUser: Me | null,
): PostView {
  return {
    id,
    content,
    visibility,
    likeCount: 0,
    likedByMe: false,
    createdAt: new Date().toISOString(),
    author: {
      name: currentUser?.name ?? "",
      image: currentUser?.image ?? null,
      publicId: currentUser?.publicId ?? "",
    },
    song: {
      isrc,
      appleSongId: song.id,
      title: song.attributes.name,
      artistName: song.attributes.artistName,
      albumName: song.attributes.albumName ?? null,
      durationMs: song.attributes.durationInMillis ?? null,
      artworkUrl: song.attributes.artwork?.url ?? null,
      url: song.attributes.url ?? null,
    },
  };
}

export function useChatWorkspace(currentUser: Me | null) {
  const queryClient = useQueryClient();
  const createPost = useMutation(createPostMutation);

  const [mode, setMode] = useState<"review" | "listening">("review");
  const [draft, setDraft] = useState("");
  const [selectedSong, setSelectedSong] = useState<AppleSong | null>(null);
  const [visibility, setVisibility] = useState<PostVisibility>("public");
  const [turns, setTurns] = useState<Array<MobileChatTurn>>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // 送信のたびに増やし、入力欄を作り直す。iOS の複数行の入力欄は、外から空にしても伸びた高さが戻らないため。
  const [inputResetKey, setInputResetKey] = useState(0);
  const [hintAngles] = useState(() => pickEmptyHintAngles(3));
  const [placeholder, setPlaceholder] = useState(() => pickEmptyPlaceholder(null));
  // 入力欄の外を押して閉じた曲の検索候補。下書きを変えるか、もう一度開くまで閉じたままにする（web と同じ）。
  const [searchDismissed, setSearchDismissed] = useState(false);

  const trigger = parseSongTrigger(draft);
  const searchQuery = mode === "listening" ? draft.trim() : (trigger?.query.trim() ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    if (!searchQuery) {
      return;
    }
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const effectiveQuery = searchQuery ? debouncedQuery : "";
  const songPickerOpen =
    !searchDismissed && (mode === "listening" ? draft.trim().length > 0 : Boolean(trigger));

  const songSearch = useQuery({
    queryKey: ["apple-music", "songs", effectiveQuery],
    queryFn: toQueryFn(({ signal }) => searchAppleSongs(effectiveQuery, signal)),
    enabled: songPickerOpen && effectiveQuery.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const handleChangeDraft = (next: string) => {
    setDraft(mode === "review" ? normalizeSongTriggerDraft(next) : next);
    setSubmitError(null);
    setSearchDismissed(false);
  };

  const openSongSearch = () => {
    setSearchDismissed(false);
    if (mode === "review" && !selectedSong && !trigger) {
      setDraft((prev) => (prev.trim() === "" ? "@" : `${prev} @`));
    }
  };

  const attachLoggedSong = (log: ListeningLogView) => {
    haptics.selection();
    setMode("review");
    setSelectedSong({
      id: log.song.appleSongId,
      attributes: {
        name: log.song.title ?? "（曲名なし）",
        artistName: log.song.artistName ?? "",
        albumName: log.song.albumName ?? undefined,
        isrc: log.song.isrc,
        artwork: log.song.artworkUrl ? { url: log.song.artworkUrl } : undefined,
        url: log.song.url ?? undefined,
      },
    });
    setPlaceholder(pickEmptyPlaceholder(null));
  };

  const selectSong = (song: AppleSong) => {
    haptics.selection();
    setSelectedSong(song);
    setDraft("");
    setSubmitError(null);
  };

  const clearSong = () => {
    haptics.selection();
    setSelectedSong(null);
  };

  const toggleVisibility = () => {
    haptics.selection();
    setVisibility((prev) => (prev === "public" ? "private" : "public"));
  };

  const selectHintAngle = (angleId: (typeof hintAngles)[number]["id"]) => {
    haptics.selection();
    setPlaceholder((prev) => pickEmptyPlaceholder(angleId, prev));
  };

  const submitPost = async () => {
    const content = draft.trim();
    if (!selectedSong || !content || createPost.isPending) {
      return;
    }
    const isrc = selectedSong.attributes.isrc;
    if (!isrc) {
      setSubmitError("この曲は ISRC が見つからないため投稿できません");
      return;
    }

    // 送信を押したらすぐに組を出し、入力欄を空にする。保存に失敗したら組を消して、書いた内容を戻す。
    setSubmitError(null);
    const turnId = `pending-${Date.now()}`;
    const sentSong = selectedSong;
    const sentDraft = draft;
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        post: buildPendingPost(turnId, selectedSong, isrc, content, visibility, currentUser),
        pending: true,
      },
    ]);
    setDraft("");
    setSelectedSong(null);
    setInputResetKey((n) => n + 1);

    const created = await fromMutateAsync(
      createPost.mutateAsync({
        songId: selectedSong.id,
        isrc,
        content,
        visibility,
      }),
    );

    if (created instanceof Error) {
      setTurns((prev) => prev.filter((turn) => turn.id !== turnId));
      // 待っている間に次を書き始めていたら、そちらを残す。
      setDraft((prev) => (prev === "" ? sentDraft : prev));
      setSelectedSong((prev) => prev ?? sentSong);
      setSubmitError(created.message);
      haptics.error();
      return;
    }

    haptics.success();
    const createdPostView: PostView = {
      ...created,
      author: {
        name: currentUser?.name ?? "",
        image: currentUser?.image ?? null,
        publicId: currentUser?.publicId ?? "",
      },
      likeCount: 0,
      likedByMe: false,
    };
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id === turnId ? { id: turnId, post: createdPostView, pending: false } : turn,
      ),
    );
    void queryClient.invalidateQueries({ queryKey: ["users", "posts"] });
  };

  return {
    mode,
    setMode,
    draft,
    selectedSong,
    visibility,
    turns,
    submitError,
    inputResetKey,
    isSubmitting: createPost.isPending,
    hintAngles,
    placeholder,
    songPickerOpen,
    searchQuery,
    songResults: songSearch.data ?? [],
    // 入力を待っている間（debounce 中）も検索中として扱い、「一致する曲が見つかりません」を一瞬出さない。
    songSearching:
      songSearch.isFetching || (searchQuery.length > 0 && searchQuery !== debouncedQuery),
    handleChangeDraft,
    openSongSearch,
    dismissSongSearch: () => setSearchDismissed(true),
    selectSong,
    attachLoggedSong,
    clearSong,
    setVisibility,
    toggleVisibility,
    selectHintAngle,
    submitPost,
  };
}
