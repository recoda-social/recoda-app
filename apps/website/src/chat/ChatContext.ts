import type { RefObject } from "react";
import type { PostVisibility } from "db/constants";
import type { AppleSong } from "#/lib/musickit";
import { createCompoundContext } from "#/lib/compound";
import type { CompoundContextValue } from "#/lib/compound";
import type { ChatTurn } from "./types";

export type SongSearchTrigger = "@" | "/";

type ChatState = {
  turns: Array<ChatTurn>;
  selectedSong: AppleSong | null;
  draft: string;
  length: number;
  canSubmit: boolean;
  isSubmitting: boolean;
  isComposing: boolean;
  lastSubmission: { id: string; length: number } | null;
  searchTrigger: SongSearchTrigger | null;
  searchQuery: string;
  menuOpen: boolean;
  keyboardOpen: boolean;
  /** 感想の入力欄にフォーカスがあるか */
  inputFocused: boolean;
  songs: Array<AppleSong>;
  songsLoading: boolean;
  highlightedIndex: number;
  /** 次に送る感想の公開範囲。投稿したあとも、変えるまで同じ値を使う */
  visibility: PostVisibility;
};

type ChatActions = {
  selectSong: (song: AppleSong) => void;
  clearSong: () => void;
  updateDraft: (value: string) => void;
  setComposing: (composing: boolean) => void;
  openSongSearch: (trigger: SongSearchTrigger) => void;
  dismissSongSearch: () => void;
  submit: () => void;
  setKeyboardOpen: (open: boolean) => void;
  setInputFocused: (focused: boolean) => void;
  highlightSong: (index: number) => void;
  moveHighlight: (direction: -1 | 1) => void;
  registerTextarea: (el: HTMLTextAreaElement | null) => void;
  registerComposer: (el: HTMLElement | null) => void;
  setVisibility: (visibility: PostVisibility) => void;
};

type ChatMeta = {
  maxLength: number;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  composerRef: RefObject<HTMLElement | null>;
  composerEl: HTMLElement | null;
  pickerId: string;
};

type ChatContextValue = CompoundContextValue<ChatState, ChatActions, ChatMeta>;

export const [ChatContext, useChat] = createCompoundContext<ChatContextValue>(
  "useChat は ChatProvider の中で使う",
);
