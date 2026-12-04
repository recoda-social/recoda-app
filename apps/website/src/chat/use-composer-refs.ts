import { useCallback, useRef, useState } from "react";

// 入力欄とコンポーザーの DOM 要素を、ref と state の両方で持つ。
// composerEl は、要素が変わったときに再描画させたい使う側のために state でも持つ。
export function useComposerRefs() {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerRef = useRef<HTMLElement | null>(null);
  const [composerEl, setComposerEl] = useState<HTMLElement | null>(null);

  const registerTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    textareaRef.current = el;
  }, []);
  const registerComposer = useCallback((el: HTMLElement | null) => {
    composerRef.current = el;
    setComposerEl((prev) => (prev === el ? prev : el));
  }, []);

  return { textareaRef, composerRef, composerEl, registerTextarea, registerComposer };
}
