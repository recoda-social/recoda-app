import { POST_CONTENT_MAX } from "db/constants";
import type { PostVisibility } from "db/constants";
import { useId, useState } from "react";
import type { ReactNode } from "react";
import { ChatContext } from "./ChatContext";
import { useComposerDraft } from "./use-composer-draft";
import { useComposerRefs } from "./use-composer-refs";
import { usePostSubmission } from "./use-post-submission";
import { useSongSearch } from "./use-song-search";

export function ChatProvider({
  userPublicId,
  children,
}: {
  userPublicId?: string;
  children: ReactNode;
}) {
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [isComposing, setComposing] = useState(false);
  const [visibility, setVisibility] = useState<PostVisibility>("public");
  const pickerId = useId();

  const refs = useComposerRefs();
  const composer = useComposerDraft(refs.textareaRef);
  const search = useSongSearch({
    draft: composer.draft,
    searchDismissed: composer.searchDismissed,
  });
  const submission = usePostSubmission({
    userPublicId,
    draft: composer.draft,
    selectedSong: composer.selectedSong,
    visibility,
    textareaRef: refs.textareaRef,
    resetComposer: composer.resetComposer,
  });

  return (
    <ChatContext
      value={{
        state: {
          turns: submission.turns,
          selectedSong: composer.selectedSong,
          draft: composer.draft,
          length: submission.length,
          canSubmit: submission.canSubmit,
          isSubmitting: submission.isSubmitting,
          isComposing,
          lastSubmission: submission.lastSubmission,
          searchTrigger: search.searchTrigger,
          searchQuery: search.searchQuery,
          menuOpen: search.menuOpen,
          keyboardOpen,
          inputFocused,
          songs: search.songs,
          songsLoading: search.songsLoading,
          highlightedIndex: search.highlightedIndex,
          visibility,
        },
        actions: {
          selectSong: composer.selectSong,
          clearSong: composer.clearSong,
          updateDraft: composer.updateDraft,
          setComposing,
          openSongSearch: composer.openSongSearch,
          dismissSongSearch: composer.dismissSongSearch,
          submit: submission.submit,
          setKeyboardOpen,
          setInputFocused,
          highlightSong: search.highlightSong,
          moveHighlight: search.moveHighlight,
          registerTextarea: refs.registerTextarea,
          registerComposer: refs.registerComposer,
          setVisibility,
        },
        meta: {
          maxLength: POST_CONTENT_MAX,
          textareaRef: refs.textareaRef,
          composerRef: refs.composerRef,
          composerEl: refs.composerEl,
          pickerId,
        },
      }}
    >
      {children}
    </ChatContext>
  );
}
