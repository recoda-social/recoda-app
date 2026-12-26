import type { AppleSong } from "app-core";
import { createCompoundContext } from "compound";
import type { ComponentRef, RefObject } from "react";
import type { TextInput } from "react-native";
import type { MobileChatTurn } from "./use-chat-workspace.ts";

type ComposerMode = "review" | "listening";
type PostVisibility = "public" | "private";

type ChatWorkspaceContextState = {
  mode: ComposerMode;
  visibility: PostVisibility;
  turns: ReadonlyArray<MobileChatTurn>;
  selectedSong: AppleSong | null;
  draft: string;
  placeholder: string;
  songResults: ReadonlyArray<AppleSong>;
  songSearching: boolean;
  songPickerOpen: boolean;
  searchQuery: string;
  isSubmitting: boolean;
  submitError: string | null;
  /** 入力欄の key。送信のたびに変わり、空にした入力欄の高さを戻す。 */
  inputResetKey: number;
  draftLength: number;
  maxReviewLength: number;
  overLimit: boolean;
  canSend: boolean;
  remainingHints: number;
  maxHintCount: number;
  writingReview: boolean;
  /** 選んだ曲の試聴が鳴っているか。曲の横のボタンを、再生と一時停止で切り替える。 */
  selectedSongPlaying: boolean;
  /** 選んだ曲を流せるか（試聴があるか、Apple Music と連携していてフル再生できるか）。 */
  selectedSongPlayable: boolean;
};

type ChatWorkspaceContextActions = {
  changeMode: (mode: ComposerMode) => void;
  setVisibility: (visibility: PostVisibility) => void;
  changeDraft: (text: string) => void;
  selectSong: (song: AppleSong) => void;
  clearSong: () => void;
  pickSong: () => void;
  requestHint: () => void;
  submitPost: () => void;
  focusInput: () => void;
  blurInput: () => void;
  dismissKeyboard: () => void;
  /** 入力欄の外を押したとき。キーボードと曲の検索候補を閉じる。 */
  dismissOutside: () => void;
  playSelectedSong: () => void;
};

type ChatWorkspaceContextMeta = {
  inputRef: RefObject<ComponentRef<typeof TextInput> | null>;
};

export type ChatWorkspaceContextValue = {
  state: ChatWorkspaceContextState;
  actions: ChatWorkspaceContextActions;
  meta: ChatWorkspaceContextMeta;
};

export const [ChatWorkspaceContext, useChatWorkspaceContext] =
  createCompoundContext<ChatWorkspaceContextValue>(
    "ChatComposer のパーツは HomeProvider の中で使ってください",
  );
