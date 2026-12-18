import { useMutation, useQueryClient } from "@tanstack/react-query";
import { POST_CONTENT_MAX } from "db/constants";
import type { PostVisibility } from "db/constants";
import { useState } from "react";
import type { RefObject } from "react";
import type { AppleSong } from "#/lib/musickit";
import { createPostMutation } from "#/lib/posts";
import { useReel } from "#/reel/ReelContext";
import { getTodayDateKey } from "./listening/calendar-utils";
import type { ChatTurn } from "./types";

// API・DB の length() と同じコードポイント単位で数える（ADR 0012）。
const countCharacters = (text: string) => Array.from(text.trim()).length;

// 感想の送信と、送信に応じて積み上がる会話の turn を持つ。
export function usePostSubmission({
  userPublicId,
  draft,
  selectedSong,
  visibility,
  textareaRef,
  resetComposer,
}: {
  userPublicId?: string;
  draft: string;
  selectedSong: AppleSong | null;
  visibility: PostVisibility;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  resetComposer: () => void;
}) {
  const queryClient = useQueryClient();
  const reel = useReel();
  const [turns, setTurns] = useState<Array<ChatTurn>>([]);
  const [lastSubmission, setLastSubmission] = useState<{ id: string; length: number } | null>(null);

  const mutation = useMutation({
    ...createPostMutation,
    onSuccess: (created, variables) => {
      setTurns((prev) => [
        ...prev,
        {
          id: `assistant-${created.id}`,
          kind: "assistant",
          postId: created.id,
          songTitle: created.song.title ?? variables.songId,
          createdAt: new Date(),
        },
      ]);
      if (userPublicId) {
        void queryClient.invalidateQueries({ queryKey: ["users", "posts", userPublicId] });
      }
      void queryClient.invalidateQueries({ queryKey: ["listening-logs"] });
      void queryClient.invalidateQueries({ queryKey: ["posts", "blind", "quota"] });
    },
    onError: (error) => {
      setTurns((prev) => [
        ...prev,
        {
          id: `error-${crypto.randomUUID()}`,
          kind: "assistant-error",
          message: error.message,
          createdAt: new Date(),
        },
      ]);
    },
  });

  const length = countCharacters(draft);
  const isrc = selectedSong?.attributes.isrc;
  const canSubmit =
    !!selectedSong && !!isrc && length > 0 && length <= POST_CONTENT_MAX && !mutation.isPending;

  const submit = () => {
    if (!canSubmit || !selectedSong || !isrc) {
      return;
    }
    textareaRef.current?.blur();
    const content = draft.trim();
    const song = selectedSong;
    const submissionId = crypto.randomUUID();

    setLastSubmission({ id: submissionId, length: content.length });
    setTurns((prev) => [
      ...prev,
      {
        id: `user-${submissionId}`,
        kind: "user",
        song,
        content,
        createdAt: new Date(),
      },
    ]);
    resetComposer();
    // 送信のタップの中で、リールの試聴を流す準備をする。iOS はユーザーの操作の中でしか音を出し始められないため。ここでは何も鳴らさない。
    reel.actions.prime();

    mutation.mutate({
      songId: song.id,
      isrc,
      content,
      listenedOn: getTodayDateKey(),
      visibility,
    });
  };

  return {
    turns,
    lastSubmission,
    length,
    canSubmit,
    isSubmitting: mutation.isPending,
    submit,
  };
}
