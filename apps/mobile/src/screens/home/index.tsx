import { artworkUrl } from "app-core";
import type { AppleSong, ListeningLogView, Me } from "app-core";
import { useEffect, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import { Keyboard, Platform, View } from "react-native";
import type { TextInput } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { MiniPlayerBar } from "@/components/mini-player-bar.tsx";
import { withAlpha } from "@/lib/color.ts";
import { haptics } from "@/lib/haptics.ts";
import { useSignedInUser } from "@/providers/SignedInUser.ts";
import { usePreviewAudio } from "@/providers/PreviewAudioProvider.tsx";
import type { PreviewTrack } from "@/providers/PreviewAudioProvider.tsx";
import {
  ComposerHeader,
  ListeningComposer,
  ListeningSongPicker,
  ReviewComposer,
  ReviewSongPicker,
} from "./ChatComposer.tsx";
import { useChatFeed } from "./ChatFeedContext.ts";
import { ChatWorkspaceContext, useChatWorkspaceContext } from "./ChatWorkspaceContext.ts";
import { ListeningCalendarContext } from "./ListeningCalendarContext.ts";
import { ChatFeed } from "./ChatFeed.tsx";
import { ListeningCalendarStrip, ListeningWeekStrip } from "./ListeningCalendarStrip.tsx";
import { useChatWorkspace } from "./use-chat-workspace.ts";
import { useListeningCalendar } from "./use-listening-calendar.ts";

const MAX_REVIEW_LENGTH = 140;
const MAX_HINT_COUNT = 2;

/**
 * 入力欄より上の領域。投稿がまだなければ案内を出し、感想を書いているあいだは案内も出さない。
 * 投稿があれば、組の並びを出す。
 */
function HomeFeed() {
  const { state } = useChatWorkspaceContext();
  if (state.turns.length > 0) {
    return (
      <ChatFeed.Frame>
        <ChatFeed.Turns />
      </ChatFeed.Frame>
    );
  }
  if (state.writingReview) {
    return <ChatFeed.Frame />;
  }
  return (
    <ChatFeed.Frame>
      <ChatFeed.Empty />
    </ChatFeed.Frame>
  );
}

/**
 * 上の帯。投稿があるときは「聴いた曲」をリストの先頭へ移し、投稿を上端へ送ったときに一緒に隠す。
 * 帯はリストの上に浮かせ、投稿はガラスの日付のマスの下をくぐって流れる。
 * 境目に線を引かず、帯の後ろに画面の地の色から透明へ抜ける幕を敷いて、流れてきた投稿を少しずつ沈める。
 */
function HomeCalendar() {
  const { state } = useChatWorkspaceContext();
  const { state: feedState, actions: feedActions } = useChatFeed();
  const { theme } = useUnistyles();
  const insets = useSafeAreaInsets();
  if (state.writingReview) {
    return null;
  }
  return (
    <View
      pointerEvents="box-none"
      onLayout={(event) => feedActions.setCalendarHeight(event.nativeEvent.layout.height)}
      style={styles.calendarOverlay}
    >
      <View
        pointerEvents="none"
        style={[
          styles.calendarScrim,
          {
            backgroundImage: calendarScrimGradient(
              theme.colors.bg,
              feedState.measuredCalendarHeight,
              insets.top,
            ),
          },
        ]}
      />
      {state.turns.length > 0 ? <ListeningWeekStrip /> : <ListeningCalendarStrip />}
    </View>
  );
}

/** 帯の下端から、幕をさらにこれだけ伸ばして透明へ抜く。 */
const SCRIM_FADE_PX = 28;
/** 帯の上端（安全領域の下）から、月の見出しの行の下端まで。この範囲は幕を不透明にして、見出しを読みやすく保つ。 */
const SCRIM_SOLID_PX = 8 + 40;

/**
 * 帯の後ろに敷く幕のグラデーション。見出しの行までは地の色のまま、日付のマスの後ろで半分ほど透かし、
 * 帯の下へ SCRIM_FADE_PX だけはみ出して透明になる。マスのガラスには投稿の色がほんのり映り、
 * 帯の下端に境目の線ができない。
 */
function calendarScrimGradient(bg: string, height: number, topInset: number): string {
  const total = height + SCRIM_FADE_PX;
  if (total <= SCRIM_FADE_PX) {
    return `linear-gradient(to bottom, ${bg} 0%, ${withAlpha(bg, 0)} 100%)`;
  }
  const solidEnd = Math.min(1, (topInset + SCRIM_SOLID_PX) / total) * 100;
  const stripEnd = (height / total) * 100;
  return [
    "linear-gradient(to bottom",
    `${bg} 0%`,
    `${bg} ${solidEnd.toFixed(1)}%`,
    `${withAlpha(bg, 0.55)} ${stripEnd.toFixed(1)}%`,
    `${withAlpha(bg, 0)} 100%)`,
  ].join(", ");
}

function ChatWorkspaceProvider({
  chat,
  recordSong,
  children,
}: {
  chat: ReturnType<typeof useChatWorkspace>;
  recordSong: (song: AppleSong) => Promise<boolean>;
  children: ReactNode;
}) {
  const { state: previewState, actions: previewActions } = usePreviewAudio();
  const [hintUsed, setHintUsed] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  // キーボードが閉じたら（外を押した・下へスワイプした・検索結果を広く表示した）、入力欄のフォーカスも外す。
  // フォーカスが残ると、隠したカレンダーと案内が戻らず、次に入力欄を押しても onFocus が来ない。
  useEffect(() => {
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const sub = Keyboard.addListener(hideEvent, () => {
      inputRef.current?.blur();
      setInputFocused(false);
    });
    return () => sub.remove();
  }, []);

  const draftLength = chat.draft.trim().length;
  const overLimit = draftLength > MAX_REVIEW_LENGTH;
  const canSend =
    chat.mode === "review" &&
    Boolean(chat.selectedSong) &&
    draftLength > 0 &&
    !overLimit &&
    !chat.isSubmitting;
  const remainingHints = Math.max(0, MAX_HINT_COUNT - hintUsed);
  const writingReview = chat.mode === "review" && inputFocused;
  const selectedSongPlaying =
    previewState.isPlaying &&
    chat.selectedSong !== null &&
    previewState.track?.id === chat.selectedSong.id;

  const selectSong = (song: AppleSong) => {
    if (chat.mode === "listening") {
      void recordSong(song).then((ok) => {
        if (ok) {
          chat.handleChangeDraft("");
        }
      });
      return;
    }
    chat.selectSong(song);
  };

  const pickSong = () => {
    if (inputRef.current?.isFocused()) {
      chat.openSongSearch();
      return;
    }
    inputRef.current?.focus();
  };

  const requestHint = () => {
    const nextAngle = chat.hintAngles[hintUsed % chat.hintAngles.length];
    if (!nextAngle || remainingHints <= 0) {
      return;
    }
    chat.selectHintAngle(nextAngle.id);
    setHintUsed((n) => n + 1);
  };

  // 選んだ曲。Apple Music と連携していれば、試聴ではなく初めからフル再生する。
  const selectedTrack: PreviewTrack | null = chat.selectedSong
    ? {
        id: chat.selectedSong.id,
        title: chat.selectedSong.attributes.name,
        artistName: chat.selectedSong.attributes.artistName,
        artworkUrl: artworkUrl(chat.selectedSong.attributes.artwork, 240),
        previewUrl: chat.selectedSong.attributes.previews?.[0]?.url ?? null,
        appleSongId: chat.selectedSong.id,
        catalogSong: chat.selectedSong,
      }
    : null;
  const selectedSongPlayable = selectedTrack !== null && previewActions.canPlay(selectedTrack);

  const playSelectedSong = () => {
    if (!selectedTrack || !selectedSongPlayable) {
      return;
    }
    haptics.selection();
    previewActions.playTrack(selectedTrack);
  };

  return (
    <ChatWorkspaceContext
      value={{
        state: {
          mode: chat.mode,
          visibility: chat.visibility,
          turns: chat.turns,
          selectedSong: chat.selectedSong,
          draft: chat.draft,
          placeholder: chat.placeholder,
          songResults: chat.songResults,
          songSearching: chat.songSearching,
          songPickerOpen: chat.songPickerOpen,
          searchQuery: chat.searchQuery,
          isSubmitting: chat.isSubmitting,
          submitError: chat.submitError,
          inputResetKey: chat.inputResetKey,
          draftLength,
          maxReviewLength: MAX_REVIEW_LENGTH,
          overLimit,
          canSend,
          remainingHints,
          maxHintCount: MAX_HINT_COUNT,
          writingReview,
          selectedSongPlaying,
          selectedSongPlayable,
        },
        actions: {
          changeMode: (next) => {
            chat.setMode(next);
            chat.handleChangeDraft("");
          },
          setVisibility: chat.setVisibility,
          changeDraft: chat.handleChangeDraft,
          selectSong,
          clearSong: chat.clearSong,
          pickSong,
          requestHint,
          submitPost: () => {
            // 送ったら、返ってくる似た感想が見えるようにキーボードを閉じる。
            Keyboard.dismiss();
            void chat.submitPost();
            setHintUsed(0);
          },
          focusInput: () => {
            setInputFocused(true);
            chat.openSongSearch();
          },
          blurInput: () => setInputFocused(false),
          dismissKeyboard: () => Keyboard.dismiss(),
          dismissOutside: () => {
            Keyboard.dismiss();
            chat.dismissSongSearch();
          },
          playSelectedSong,
        },
        meta: { inputRef },
      }}
    >
      {children}
    </ChatWorkspaceContext>
  );
}

function HomeWorkspaceProvider({ user, children }: { user: Me; children: ReactNode }) {
  const chat = useChatWorkspace(user);
  const calendar = useListeningCalendar(true);
  const [activeLog, setActiveLog] = useState<ListeningLogView | null>(null);

  return (
    <ListeningCalendarContext
      value={{
        state: {
          selectedDate: calendar.selectedDate,
          todayKey: calendar.todayKey,
          visibleYear: calendar.visibleYear,
          visibleMonthIndex: calendar.visibleMonthIndex,
          expanded: calendar.expanded,
          weekCells: calendar.weekCells,
          monthWeeks: calendar.monthWeeks,
          logsByDate: calendar.logsByDate,
          selectedLogs: calendar.selectedLogs,
          isRecording: calendar.isRecording,
          actionError: calendar.actionError,
          activeLog,
        },
        actions: {
          selectDate: calendar.selectDate,
          prevPeriod: calendar.prevPeriod,
          nextPeriod: calendar.nextPeriod,
          toggleExpanded: calendar.toggleExpanded,
          openLogSheet: setActiveLog,
          closeLogSheet: () => setActiveLog(null),
          writeReviewForActiveLog: () => {
            if (!activeLog) {
              return;
            }
            const target = activeLog;
            setActiveLog(null);
            chat.attachLoggedSong(target);
          },
          removeActiveLog: () => {
            if (!activeLog) {
              return;
            }
            const targetId = activeLog.id;
            setActiveLog(null);
            void calendar.removeLog(targetId);
          },
          recordSong: calendar.recordSong,
        },
        meta: {},
      }}
    >
      <ChatWorkspaceProvider chat={chat} recordSong={calendar.recordSong}>
        {children}
      </ChatWorkspaceProvider>
    </ListeningCalendarContext>
  );
}

function HomeBottomDock() {
  const { state } = useChatWorkspaceContext();
  const { state: feedState, actions: feedActions, meta: feedMeta } = useChatFeed();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardStickyView
      offset={{ closed: 0, opened: feedState.keyboardOffset }}
      pointerEvents="box-none"
      style={styles.bottomDock}
    >
      {state.songPickerOpen ? (
        state.mode === "listening" ? (
          <ListeningSongPicker />
        ) : (
          <ReviewSongPicker />
        )
      ) : null}
      <View ref={feedMeta.composerDockRef} onLayout={feedActions.onComposerDockLayout}>
        <MiniPlayerBar />
        <View style={styles.composerWrap(insets.bottom)}>
          <ComposerHeader />
          {state.mode === "listening" ? (
            <ListeningComposer key="listening" />
          ) : (
            <ReviewComposer key="review" />
          )}
        </View>
      </View>
    </KeyboardStickyView>
  );
}

function HomeWorkspaceContent() {
  return (
    <ChatFeed.Provider>
      <View style={styles.screen}>
        <HomeFeed />
        <HomeCalendar />
        <HomeBottomDock />
      </View>
    </ChatFeed.Provider>
  );
}

export function HomeScreen() {
  const { user } = useSignedInUser().state;

  return (
    <HomeWorkspaceProvider user={user}>
      <HomeWorkspaceContent />
    </HomeWorkspaceProvider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  // リストの上に重ねる。下の入力欄ドック（bottomDock）と同じく、画面の端に固定して浮かせる。
  calendarOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: rt.insets.top + 8,
    paddingBottom: theme.space.px8,
  },
  calendarScrim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: -SCRIM_FADE_PX,
  },
  bottomDock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  composerWrap: (bottomInset: number) => ({
    paddingHorizontal: theme.space.px16,
    paddingBottom: bottomInset + theme.space.px12,
    gap: theme.gap.inline,
  }),
}));
