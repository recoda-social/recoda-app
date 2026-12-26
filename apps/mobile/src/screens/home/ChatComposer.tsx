import { artworkUrl } from "app-core";
import type { AppleSong } from "app-core";
import { formatJapaneseDate, shiftDateKey } from "app-core/chat";
import { defineCompound } from "compound";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import Animated, { Easing, FadeIn, LinearTransition } from "react-native-reanimated";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  GlassActionButton,
  GlassSelectMenu,
  GlassProminentIconButton,
  GlassSegmentedControl,
  GlassSurface,
} from "@/components/liquid-glass/index.ts";
import { SongArtwork } from "@/components/song-artwork.tsx";
import { useChatFeed } from "./ChatFeedContext.ts";
import { useChatWorkspaceContext } from "./ChatWorkspaceContext.ts";
import { useListeningCalendarContext } from "./ListeningCalendarContext.ts";

const COMPOSER_MODES = [
  { value: "review" as const, label: "感想を書く" },
  { value: "listening" as const, label: "曲だけを記録" },
];

// モードを切り替えたときの動き。入力欄の高さが変わって行が上下する分を滑らかにつなぎ、入れ替わる部品はふわっと出す。
// 動きを減らす設定では、Reanimated が既定でアニメーションを省く。
const MODE_LAYOUT_TRANSITION = LinearTransition.duration(220).easing(Easing.out(Easing.cubic));
const MODE_ENTERING = FadeIn.duration(180);

const VISIBILITY_OPTIONS = [
  {
    value: "public" as const,
    label: "全員に公開",
    description: "プロフィール・検索・似た感想に出ます",
    systemImage: "globe" as const,
  },
  {
    value: "private" as const,
    label: "自分だけ",
    description: "あなたにだけ見えます",
    systemImage: "lock" as const,
  },
];

function SongResultRow({ song }: { song: AppleSong }) {
  const { selectSong } = useChatWorkspaceContext().actions;

  return (
    <Pressable
      onPress={() => selectSong(song)}
      style={({ pressed }) => [
        pickerStyles.songResultRow,
        pressed ? pickerStyles.pressedRow : null,
      ]}
    >
      <SongArtwork.Thumb uri={artworkUrl(song.attributes.artwork, 96)} />
      <View style={pickerStyles.songResultMeta}>
        <Text numberOfLines={1} style={pickerStyles.songResultTitle}>
          {song.attributes.name}
        </Text>
        <Text numberOfLines={1} style={pickerStyles.songResultArtist}>
          {song.attributes.artistName}
        </Text>
      </View>
    </Pressable>
  );
}

function SongPickerResults() {
  const { state, actions } = useChatWorkspaceContext();
  const keyboardVisible = useKeyboardState((s) => s.isVisible);

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" style={pickerStyles.scroll}>
        {state.songResults.map((song) => (
          <SongResultRow key={song.id} song={song} />
        ))}
      </ScrollView>
      {keyboardVisible ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="キーボードを閉じて検索結果を広く表示する"
          onPress={actions.dismissKeyboard}
          style={({ pressed }) => [
            pickerStyles.expandBtn,
            pressed ? pickerStyles.pressedRow : null,
          ]}
        >
          <Text style={pickerStyles.expandLabel}>検索結果を広く表示</Text>
        </Pressable>
      ) : null}
    </>
  );
}

/** 感想を書くモード用の曲検索ピッカー。 */
export function ReviewSongPicker() {
  const { state } = useChatWorkspaceContext();
  const { composerDockHeight, keyboardOffset } = useChatFeed().state;
  const status = state.songSearching
    ? "曲を検索中…"
    : state.songResults.length > 0
      ? `${state.songResults.length} 件の曲`
      : state.selectedSong
        ? "曲名やアーティスト名を入力して絞り込む"
        : "まずは曲を検索して選択してください";
  const emptyText = state.searchQuery
    ? `「${state.searchQuery}」に一致する曲が見つかりません`
    : "曲名やアーティスト名を入力してください";

  return (
    <View style={pickerStyles.shell(composerDockHeight, keyboardOffset)}>
      <GlassSurface.Regular style={pickerStyles.container}>
        <Text style={pickerStyles.status}>{status}</Text>
        {state.songResults.length > 0 ? (
          <SongPickerResults />
        ) : !state.songSearching ? (
          <Text style={pickerStyles.empty}>{emptyText}</Text>
        ) : null}
      </GlassSurface.Regular>
    </View>
  );
}

/** 曲だけを記録モード用の曲検索ピッカー。 */
export function ListeningSongPicker() {
  const { state } = useChatWorkspaceContext();
  const { composerDockHeight, keyboardOffset } = useChatFeed().state;
  const { theme } = useUnistyles();
  const emptyText = state.searchQuery
    ? `「${state.searchQuery}」に一致する曲が見つかりません`
    : "曲名やアーティスト名を入力してください";

  return (
    <View style={pickerStyles.shell(composerDockHeight, keyboardOffset)}>
      <GlassSurface.Regular style={pickerStyles.container}>
        {state.songResults.length > 0 ? (
          <SongPickerResults />
        ) : state.songSearching ? (
          <View style={pickerStyles.loading}>
            <ActivityIndicator size="small" color={theme.colors.muted} />
          </View>
        ) : (
          <Text style={pickerStyles.empty}>{emptyText}</Text>
        )}
      </GlassSurface.Regular>
    </View>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <GlassSurface.Interactive style={composerStyles.glass}>{children}</GlassSurface.Interactive>
  );
}

function SelectedSong() {
  const { state, actions } = useChatWorkspaceContext();
  const { theme } = useUnistyles();
  const song = state.selectedSong;

  if (!song) {
    return null;
  }

  return (
    <View style={composerStyles.selectedSongBar}>
      <SongArtwork.Thumb uri={artworkUrl(song.attributes.artwork, 96)} />
      <View style={pickerStyles.songResultMeta}>
        <Text numberOfLines={1} style={pickerStyles.songResultTitle}>
          {song.attributes.name}
        </Text>
        <Text numberOfLines={1} style={pickerStyles.songResultArtist}>
          {song.attributes.artistName}
        </Text>
      </View>
      {state.selectedSongPlayable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={state.selectedSongPlaying ? "一時停止" : "再生"}
          hitSlop={8}
          onPress={actions.playSelectedSong}
          style={composerStyles.smallIconBtn}
        >
          <SymbolView
            name={state.selectedSongPlaying ? "pause.fill" : "play.fill"}
            tintColor={theme.colors.text}
            size={14}
          />
        </Pressable>
      ) : null}
      <Pressable hitSlop={8} onPress={actions.clearSong} style={composerStyles.smallIconBtn}>
        <SymbolView name="xmark" tintColor={theme.colors.muted} size={14} />
      </Pressable>
    </View>
  );
}

function Input() {
  const { state, actions, meta } = useChatWorkspaceContext();
  const { theme } = useUnistyles();

  return (
    <TextInput
      key={state.inputResetKey}
      ref={meta.inputRef}
      value={state.draft}
      onChangeText={actions.changeDraft}
      onFocus={actions.focusInput}
      onBlur={actions.blurInput}
      placeholder={state.selectedSong ? state.placeholder : "曲を選んで感想を書く…"}
      placeholderTextColor={theme.colors.muted}
      multiline
      style={composerStyles.input}
    />
  );
}

function ErrorMessage() {
  const { submitError } = useChatWorkspaceContext().state;
  if (!submitError) {
    return null;
  }
  return (
    <Text selectable style={composerStyles.errorText}>
      {submitError}
    </Text>
  );
}

function PickSongButton() {
  const { pickSong } = useChatWorkspaceContext().actions;
  return <GlassActionButton label="曲を選ぶ" systemImage="plus" size="small" onPress={pickSong} />;
}

function HintButton() {
  const { state, actions } = useChatWorkspaceContext();
  return (
    <GlassActionButton
      label={`ヒント (${state.remainingHints}/${state.maxHintCount})`}
      systemImage="sparkles"
      size="small"
      disabled={!state.selectedSong || state.remainingHints <= 0}
      onPress={actions.requestHint}
    />
  );
}

function Counter() {
  const { state } = useChatWorkspaceContext();
  return (
    <Text style={[composerStyles.counter, state.overLimit ? composerStyles.counterOver : null]}>
      {state.draftLength} / {state.maxReviewLength}
    </Text>
  );
}

function SubmitButton() {
  const { state, actions } = useChatWorkspaceContext();
  return (
    <GlassProminentIconButton
      systemImage="arrow.up"
      disabled={!state.canSend}
      accessibilityLabel="感想を送信"
      onPress={actions.submitPost}
    />
  );
}

function Toolbar({ children }: { children: ReactNode }) {
  return <View style={composerStyles.toolbar}>{children}</View>;
}

function ToolbarGroup({ children }: { children: ReactNode }) {
  return <View style={composerStyles.toolbarGroup}>{children}</View>;
}

const ChatComposer = defineCompound({
  Frame,
  SelectedSong,
  Input,
  ErrorMessage,
  Toolbar,
  ToolbarGroup,
  PickSongButton,
  HintButton,
  Counter,
  SubmitButton,
});

function ModeSwitch() {
  const { state, actions } = useChatWorkspaceContext();
  return (
    <View style={composerStyles.modeSwitchWrap}>
      <GlassSegmentedControl
        options={COMPOSER_MODES}
        size="small"
        value={state.mode}
        onChange={actions.changeMode}
      />
    </View>
  );
}

function VisibilityMenu() {
  const { state, actions } = useChatWorkspaceContext();
  const currentVisibility =
    VISIBILITY_OPTIONS.find((option) => option.value === state.visibility) ?? VISIBILITY_OPTIONS[0];

  return (
    <GlassSelectMenu<"public" | "private">
      label={currentVisibility.label}
      systemImage={currentVisibility.systemImage}
      title="公開範囲"
      value={state.visibility}
      options={VISIBILITY_OPTIONS}
      onSelect={actions.setVisibility}
    />
  );
}

function TargetDateMenu() {
  const { state, actions } = useListeningCalendarContext();

  const dateMenuOptions = [
    { value: state.todayKey, label: `今日（${formatJapaneseDate(state.todayKey)}）` },
    {
      value: shiftDateKey(state.todayKey, -1),
      label: `昨日（${formatJapaneseDate(shiftDateKey(state.todayKey, -1))}）`,
    },
    {
      value: shiftDateKey(state.todayKey, -2),
      label: `2日前（${formatJapaneseDate(shiftDateKey(state.todayKey, -2))}）`,
    },
  ];

  return (
    <GlassSelectMenu<string>
      label={formatJapaneseDate(state.selectedDate)}
      systemImage="calendar"
      title="登録する日"
      value={state.selectedDate}
      options={dateMenuOptions}
      onSelect={actions.selectDate}
    />
  );
}

/**
 * 入力欄の上の行（モード切替 + 右端に公開範囲または登録する日）。両モードで同じものを使い続ける。
 * モードごとに作り直すと、切り替えのたびにネイティブの segmented が作り直され、選択が滑らずに飛ぶ。
 * 入力欄の高さはモードで変わるので、行の位置の移動はアニメーションでつなぐ。
 */
export function ComposerHeader() {
  const { state } = useChatWorkspaceContext();
  // 感想モードで曲の検索候補が開いている間は、候補をこの行の位置に出す（web と同じ）。
  if (state.mode === "review" && state.songPickerOpen) {
    return null;
  }

  return (
    <Animated.View layout={MODE_LAYOUT_TRANSITION} style={composerStyles.aboveTopRow}>
      <ModeSwitch />
      <Animated.View key={state.mode} entering={MODE_ENTERING}>
        {state.mode === "review" ? <VisibilityMenu /> : <TargetDateMenu />}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * 感想を書くモードの入力欄。
 * ガラスの面（GlassView）は、親の透明度を 0 から上げるとガラスが描かれず背景が消えるので、フェードで包まない。
 */
export function ReviewComposer() {
  return (
    <ChatComposer.Frame>
      <ChatComposer.SelectedSong />
      <ChatComposer.Input />
      <ChatComposer.ErrorMessage />
      <ChatComposer.Toolbar>
        <ChatComposer.ToolbarGroup>
          <ChatComposer.PickSongButton />
          <ChatComposer.HintButton />
        </ChatComposer.ToolbarGroup>
        <ChatComposer.ToolbarGroup>
          <ChatComposer.Counter />
          <ChatComposer.SubmitButton />
        </ChatComposer.ToolbarGroup>
      </ChatComposer.Toolbar>
    </ChatComposer.Frame>
  );
}

/** 曲だけを記録モードの検索欄。ReviewComposer と同じ理由で、フェードで包まない。 */
export function ListeningComposer() {
  const { state: chatState, actions: chatActions } = useChatWorkspaceContext();
  const { state: calState } = useListeningCalendarContext();
  const { theme } = useUnistyles();

  return (
    <GlassSurface.Interactive style={composerStyles.listeningSearchBox}>
      <SymbolView name="magnifyingglass" tintColor={theme.colors.muted} size={17} />
      <TextInput
        value={chatState.draft}
        onChangeText={chatActions.changeDraft}
        placeholder="曲名・アーティスト名で検索して追加（複数可）"
        placeholderTextColor={theme.colors.muted}
        returnKeyType="search"
        style={composerStyles.listeningInput}
      />
      {calState.isRecording ? <ActivityIndicator size="small" color={theme.colors.muted} /> : null}
    </GlassSurface.Interactive>
  );
}

const pickerStyles = StyleSheet.create((theme, rt) => ({
  shell: (composerDockHeight: number, keyboardOffset: number) => {
    const keyboardLift = Math.max(0, rt.insets.ime - keyboardOffset);
    const topReserved = rt.insets.top + theme.space.px8 + theme.space.px16;
    const bottomReserved = composerDockHeight + keyboardLift + theme.space.px8;
    const available = rt.screen.height - topReserved - bottomReserved;
    return {
      maxHeight: Math.min(360, Math.max(120, available)),
      marginHorizontal: theme.space.px16,
      marginBottom: theme.space.px8,
    };
  },
  container: {
    maxHeight: "100%",
    // 曲の行（corner.row）を inset.snug で囲むため、角丸は corner.popover にする。
    padding: theme.inset.snug,
    gap: theme.space.px2,
    borderRadius: theme.corner.popover,
    borderCurve: "continuous",
  },
  status: {
    paddingHorizontal: theme.space.px8,
    paddingVertical: theme.space.px2,
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
  },
  scroll: {
    flexGrow: 0,
  },
  empty: {
    padding: theme.space.px12,
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
    textAlign: "center",
  },
  loading: {
    padding: theme.space.px16,
    alignItems: "center",
  },
  expandBtn: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 36,
    // container の gap（2）と合わせて、曲の行から 4 離す。
    marginTop: theme.space.px2,
    // 曲の行と同じく、ポップオーバーの内側の角丸に揃える。
    borderRadius: theme.corner.row,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  expandLabel: {
    color: theme.colors.text,
    ...theme.typography.text.footnote,
    fontWeight: "500",
  },
  // ジャケット写真（corner.art）を inset.snug で囲むため、押したときの面の角丸は corner.row にする。
  songResultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    padding: theme.inset.snug,
    borderRadius: theme.corner.row,
    borderCurve: "continuous",
  },
  pressedRow: {
    backgroundColor: theme.colors.surfaceElevated,
  },
  songResultMeta: {
    flex: 1,
    gap: theme.space.px2,
  },
  songResultTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  songResultArtist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
}));

const composerStyles = StyleSheet.create((theme) => ({
  aboveTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.gap.inline,
  },
  modeSwitchWrap: {
    flex: 1,
    maxWidth: 224,
  },
  // 1 行の検索欄は高さを固定し、上下の余白は持たない。角丸は感想の入力欄（corner.composer）に揃える。
  listeningSearchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    height: 44,
    borderRadius: theme.corner.composer,
    borderCurve: "continuous",
    paddingHorizontal: theme.space.px16,
  },
  listeningInput: {
    flex: 1,
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
  },
  glass: {
    borderRadius: theme.corner.composer,
    borderCurve: "continuous",
    padding: theme.inset.compact,
    gap: theme.gap.inline,
  },
  // 区切り線の上下を同じ 8 にする（下は glass の gap）。
  selectedSongBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    paddingBottom: theme.space.px8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  smallIconBtn: {
    width: 32,
    height: 32,
    borderRadius: theme.corner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    minHeight: 38,
    maxHeight: 110,
    paddingVertical: theme.space.px4,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.gap.inline,
  },
  toolbarGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  counter: {
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  counterOver: {
    color: theme.colors.danger,
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.caption1,
  },
}));
