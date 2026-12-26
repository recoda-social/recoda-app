import {
  KeyboardAwareLegendList,
  useKeyboardChatComposerInset,
  useKeyboardScrollToEnd,
} from "@legendapp/list/keyboard";
import { defineCompound } from "compound";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { ChatFeedContext, useChatFeed } from "./ChatFeedContext.ts";
import type { ChatFeedListRef } from "./ChatFeedContext.ts";
import { ChatTurnItem } from "./ChatTurn.tsx";
import { useChatWorkspaceContext } from "./ChatWorkspaceContext.ts";
import { ListeningCalendar } from "./ListeningCalendarStrip.tsx";
import { useNoteGlyphImages } from "./SearchingNotes.tsx";

/** 投稿の画面のリストと、上下に浮かせた要素のレイアウト状態を持つ。音符の画像は、この画面を開いた時点で読み込んでおく。 */
function Provider({ children }: { children: ReactNode }) {
  const { state } = useChatWorkspaceContext();
  const { theme } = useUnistyles();
  const insets = useSafeAreaInsets();
  const listRef = useRef<ChatFeedListRef | null>(null);
  const composerDockRef = useRef<ComponentRef<typeof View> | null>(null);
  const [composerDockHeight, setComposerDockHeight] = useState(0);
  const [measuredCalendarHeight, setMeasuredCalendarHeight] = useState(0);
  const { contentInsetEndAdjustment, onComposerLayout } = useKeyboardChatComposerInset(
    listRef,
    composerDockRef,
  );
  const onComposerDockLayout = useCallback(
    (event: LayoutChangeEvent) => {
      onComposerLayout(event);
      setComposerDockHeight(event.nativeEvent.layout.height);
    },
    [onComposerLayout],
  );
  // 閉じているときはタブバーの上に px12、開いているときはキーボードの上に px8 だけ残す。
  const keyboardOffset = insets.bottom + (theme.space.px12 - theme.space.px8);
  const noteGlyphs = useNoteGlyphImages();
  const { freeze, scrollMessageToEnd } = useKeyboardScrollToEnd({ listRef });

  // 送ったら、最新の組をリストの上端へ送る。anchoredEndSpace が下の余白と blankSpace を確保し、
  // freeze しながらキーボードを閉じてスクロールする。
  useEffect(() => {
    if (state.turns.length === 0) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      void scrollMessageToEnd({ animated: true, closeKeyboard: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [scrollMessageToEnd, state.turns.length]);

  return (
    <ChatFeedContext
      value={{
        state: {
          noteGlyphs,
          composerDockHeight,
          // 感想を書いているあいだは帯を隠すので、リストの上の余白もなくす。
          calendarHeight: state.writingReview ? 0 : measuredCalendarHeight,
          measuredCalendarHeight,
          keyboardOffset,
        },
        actions: {
          setCalendarHeight: setMeasuredCalendarHeight,
          onComposerDockLayout,
        },
        meta: {
          listRef,
          composerDockRef,
          contentInsetEndAdjustment,
          freeze,
        },
      }}
    >
      {children}
    </ChatFeedContext>
  );
}

/** 入力欄より上の領域。押すと、web と同じくキーボードと曲の検索候補を閉じる。 */
function Frame({ children }: { children?: ReactNode }) {
  const { actions } = useChatWorkspaceContext();
  return (
    <Pressable accessible={false} onPress={actions.dismissOutside} style={styles.container}>
      {children}
    </Pressable>
  );
}

/** まだ投稿がないときの案内。浮いている帯と入力欄ドックの分だけ上下に余白を取り、視覚的な中央を合わせる。 */
function Empty() {
  const { composerDockHeight, calendarHeight } = useChatFeed().state;
  return (
    <View style={styles.emptyContainer(calendarHeight, composerDockHeight)}>
      <Text style={styles.emptyTitle}>どの曲の感想を残しますか？</Text>
      <Text style={styles.emptySub}>曲を選んで感想を送ると、近い感覚の曲が返ってきます。</Text>
    </View>
  );
}

/** 投稿と返信の組の並び。先頭の「聴いた曲」は、投稿を上端へ送ったときに一緒に隠れる。 */
function Turns() {
  const { state } = useChatWorkspaceContext();
  const { theme } = useUnistyles();
  const insets = useSafeAreaInsets();
  const { keyboardOffset, calendarHeight } = useChatFeed().state;
  const { listRef, contentInsetEndAdjustment, freeze } = useChatFeed().meta;
  const lastIndex = state.turns.length - 1;
  return (
    <KeyboardAwareLegendList
      ref={listRef}
      data={state.turns}
      keyExtractor={(item) => item.id}
      // 行はマウント時にアニメーションを始めるので、使い回さずに作り直す
      recycleItems={false}
      renderItem={({ item }) => <ChatTurnItem turn={item} />}
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <ListeningCalendar.DayShelf />
        </View>
      }
      // リストは画面の上端から始まり、iOS が安全領域の分（insets.top）を自動で空ける。
      // 残りの帯の高さを先頭の余白に足し、最初の行がガラスの帯の下から始まるようにする。
      contentContainerStyle={[
        styles.listContent,
        { paddingTop: Math.max(0, calendarHeight - insets.top) + theme.space.px12 },
      ]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardLiftBehavior="whenAtEnd"
      keyboardOffset={keyboardOffset}
      contentInsetEndAdjustment={contentInsetEndAdjustment}
      freeze={freeze}
      anchoredEndSpace={
        lastIndex >= 0
          ? { anchorIndex: lastIndex, anchorOffset: calendarHeight + theme.space.px12 }
          : undefined
      }
    />
  );
}

/** 投稿の画面のリストのパーツ。ChatFeed.Provider の中で組み合わせる。 */
export const ChatFeed = defineCompound({ Provider, Frame, Empty, Turns });

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
  },
  emptyContainer: (calendarHeight: number, composerDockHeight: number) => ({
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.px24,
    paddingTop: calendarHeight,
    paddingBottom: composerDockHeight,
    gap: theme.gap.inline,
  }),
  emptyTitle: {
    color: theme.colors.text,
    ...theme.typography.text.title3,
    fontWeight: "700",
    textAlign: "center",
  },
  emptySub: {
    color: theme.colors.muted,
    ...theme.typography.text.footnote,
    textAlign: "center",
  },
  // リストの gap は先頭のヘッダーと最初の組の間には効かないので、「聴いた曲」の下に組と組の間と同じ余白を置く。
  listHeader: {
    paddingBottom: theme.space.px32,
  },
  listContent: {
    paddingHorizontal: theme.space.px16,
    paddingVertical: theme.space.px12,
    // 組と組の間。組の中（ChatTurn の turn の gap.section）より広くする。
    gap: theme.space.px32,
  },
}));
