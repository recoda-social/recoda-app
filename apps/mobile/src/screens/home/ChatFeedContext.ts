import type { KeyboardAwareLegendList } from "@legendapp/list/keyboard";
import { createCompoundContext } from "compound";
import type { ComponentRef, RefObject } from "react";
import type { LayoutChangeEvent, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import type { NoteGlyphImages } from "./SearchingNotes.tsx";

export type ChatFeedListRef = ComponentRef<typeof KeyboardAwareLegendList>;

/** 投稿の画面のリスト（自分の投稿と返信の組の並び）と、上下に浮かせた要素のレイアウト状態。 */
export type ChatFeedContextValue = {
  state: {
    /** 先に読み込んだ音符の画像。似た感想を探し始めたらすぐ流す。 */
    noteGlyphs: NoteGlyphImages | null;
    /** 下端に浮かせた入力欄ドックの高さ（空状態の余白やリストの contentInset 用）。 */
    composerDockHeight: number;
    /** 上端に浮かせたカレンダーの帯の有効な高さ（感想を書いているあいだは 0）。リストの先頭と空状態の上の余白に使う。 */
    calendarHeight: number;
    /** カレンダーの帯の実測した高さ（後ろの幕のグラデーション計算に使う）。 */
    measuredCalendarHeight: number;
    /** キーボードが開いたときにドックが下へ潜るオフセット。 */
    keyboardOffset: number;
  };
  actions: {
    setCalendarHeight: (height: number) => void;
    onComposerDockLayout: (event: LayoutChangeEvent) => void;
  };
  meta: {
    listRef: RefObject<ChatFeedListRef | null>;
    composerDockRef: RefObject<ComponentRef<typeof View> | null>;
    contentInsetEndAdjustment: SharedValue<number>;
    freeze: SharedValue<boolean>;
  };
};

export const [ChatFeedContext, useChatFeed] = createCompoundContext<ChatFeedContextValue>(
  "ChatFeed のパーツは ChatFeed.Provider の中で使ってください",
);
