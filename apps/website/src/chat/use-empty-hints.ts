import { useCallback, useState } from "react";
import type { RefObject } from "react";
import { sendDraftAssistEvent } from "#/lib/draft-assist";
import type { EmptyHintAngle } from "#/lib/draft-assist";
import { pickEmptyPlaceholder } from "./draft-assist-copy";

// 白紙のときに出す観点ヒントで選ばれた観点と、それに合わせたプレースホルダーの文言を持つ。
export function useEmptyHints({
  getSessionId,
  textareaRef,
}: {
  getSessionId: () => string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [selectedAngle, setSelectedAngle] = useState<EmptyHintAngle | null>(null);
  const [placeholderText, setPlaceholderText] = useState<string>(() => pickEmptyPlaceholder(null));

  // 曲が変わったときに観点の選択を外し、プレースホルダーを選び直す。
  const resetEmptyHints = useCallback(() => {
    setSelectedAngle(null);
    setPlaceholderText((prev) => pickEmptyPlaceholder(null, prev));
  }, []);

  const selectEmptyHintAngle = useCallback(
    (angle: EmptyHintAngle) => {
      setSelectedAngle(angle);
      setPlaceholderText((prev) => pickEmptyPlaceholder(angle, prev));
      sendDraftAssistEvent({
        event: "empty_hint_tapped",
        draftSessionId: getSessionId(),
        angle,
      });
      textareaRef.current?.focus();
    },
    [getSessionId, textareaRef],
  );

  return { selectedAngle, placeholderText, resetEmptyHints, selectEmptyHintAngle };
}
