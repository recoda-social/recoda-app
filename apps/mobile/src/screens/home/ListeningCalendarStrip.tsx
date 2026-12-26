import { BottomSheet, RNHostView } from "@expo/ui";
import type { ListeningLogView } from "app-core";
import { formatJapaneseDate, formatMonthHeading, WEEKDAY_LABELS } from "app-core/chat";
import type { CalendarCell } from "app-core/chat";
import { defineCompound } from "compound";
import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  GlassActionButton,
  GlassButtonGroup,
  GlassGroupIconButton,
  GlassSurface,
  GlassSurfaceGroup,
} from "@/components/liquid-glass/index.ts";
import { SongArtwork } from "@/components/song-artwork.tsx";
import { withAlpha } from "@/lib/color.ts";
import { haptics } from "@/lib/haptics.ts";
import { useListeningCalendarContext } from "./ListeningCalendarContext.ts";

/**
 * 1 日分のマス。ガラスの面にして、下を流れる投稿が透けて見えるようにする。
 * 選んだ日は、ガラスに文字色を薄く混ぜたうえで内側に細い輪を引き、ほかの日と見分けられるようにする。
 */
function DayCell({ cell }: { cell: CalendarCell }) {
  const { state, actions } = useListeningCalendarContext();
  const { theme } = useUnistyles();
  const isSelected = cell.dateKey === state.selectedDate;
  const isToday = cell.dateKey === state.todayKey;
  const logs = state.logsByDate.get(cell.dateKey) ?? [];
  const firstCover = logs[0]?.song.artworkUrl;
  const weekdayLabel = WEEKDAY_LABELS[cell.weekday] ?? "";

  return (
    <GlassSurface.Interactive
      tintColor={isSelected ? withAlpha(theme.colors.text, 0.14) : undefined}
      style={styles.dayCard}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={formatJapaneseDate(cell.dateKey)}
        accessibilityState={{ selected: isSelected }}
        onPress={() => {
          haptics.selection();
          actions.selectDate(cell.dateKey);
        }}
        // ガラスの面は、親の透明度を下げると描かれなくなるので、月の外の日は中身だけを薄くする。
        style={[styles.dayBody, !cell.inCurrentMonth ? styles.dayBodyOutside : null]}
      >
        <View style={styles.dayTopRow}>
          <Text style={styles.dayWeekday}>{weekdayLabel}</Text>
          <View style={[styles.dayBadge, isToday ? styles.dayBadgeToday : null]}>
            <Text style={[styles.dayNumber, isToday ? styles.dayNumberToday : null]}>
              {cell.day}
            </Text>
          </View>
        </View>
        <View style={styles.dayArtRow}>
          {firstCover ? (
            <Image
              source={{ uri: firstCover.replace("{w}", "64").replace("{h}", "64") }}
              style={styles.miniCover}
              contentFit="cover"
            />
          ) : logs.length > 0 ? (
            <View style={styles.dot} />
          ) : null}
          {logs.length > 1 ? <Text style={styles.extraCount}>+{logs.length - 1}</Text> : null}
        </View>
      </Pressable>
      {isSelected ? <View pointerEvents="none" style={styles.selectedRing} /> : null}
    </GlassSurface.Interactive>
  );
}

function LoggedSongChip({ log }: { log: ListeningLogView }) {
  const { openLogSheet } = useListeningCalendarContext().actions;
  const title = log.song.title ?? "（曲名なし）";
  const artist = log.song.artistName ?? "";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} のメニューを開く`}
      onPress={() => {
        haptics.selection();
        openLogSheet(log);
      }}
      style={({ pressed }) => [shelfStyles.songChip, pressed ? shelfStyles.songChipPressed : null]}
    >
      <SongArtwork.Thumb uri={log.song.artworkUrl} />
      <View style={shelfStyles.songChipMeta}>
        <Text numberOfLines={1} style={shelfStyles.songChipTitle}>
          {title}
        </Text>
        {artist ? (
          <Text numberOfLines={1} style={shelfStyles.songChipArtist}>
            {artist}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

function Header() {
  const { state, actions } = useListeningCalendarContext();
  const { theme } = useUnistyles();

  return (
    <View style={styles.topBar}>
      <View style={styles.headingGroup}>
        <SymbolView name="calendar" tintColor={theme.colors.text} size={17} />
        <Text style={styles.monthHeading}>
          {formatMonthHeading(state.visibleYear, state.visibleMonthIndex)}
        </Text>
        <GlassButtonGroup>
          <GlassGroupIconButton
            systemImage="chevron.left"
            accessibilityLabel="前へ"
            onPress={actions.prevPeriod}
          />
          <GlassGroupIconButton
            systemImage="chevron.right"
            accessibilityLabel="次へ"
            onPress={actions.nextPeriod}
          />
        </GlassButtonGroup>
      </View>

      <View style={styles.topActions}>
        {state.selectedDate !== state.todayKey ? (
          <GlassActionButton
            label="今日"
            size="small"
            onPress={() => actions.selectDate(state.todayKey)}
          />
        ) : null}
        <GlassActionButton
          label={state.expanded ? "週表示" : "月全体"}
          size="small"
          onPress={actions.toggleExpanded}
        />
      </View>
    </View>
  );
}

function CalendarGrid() {
  const { state } = useListeningCalendarContext();

  if (state.expanded) {
    return (
      <GlassSurfaceGroup style={styles.monthGrid}>
        {state.monthWeeks.map((week) => (
          <View key={week[0]?.dateKey} style={styles.weekRow}>
            {week.map((cell) => (
              <DayCell key={cell.dateKey} cell={cell} />
            ))}
          </View>
        ))}
      </GlassSurfaceGroup>
    );
  }

  return (
    <GlassSurfaceGroup style={styles.weekRow}>
      {state.weekCells.map((cell) => (
        <DayCell key={cell.dateKey} cell={cell} />
      ))}
    </GlassSurfaceGroup>
  );
}

function DayShelf() {
  const { state } = useListeningCalendarContext();

  return (
    <View style={shelfStyles.dayShelfCard}>
      <View style={shelfStyles.dayShelfHeader}>
        <Text style={shelfStyles.dayShelfTitle}>
          {formatJapaneseDate(state.selectedDate)} に聴いた曲
        </Text>
        <Text style={shelfStyles.dayShelfCount}>{state.selectedLogs.length} 曲</Text>
      </View>

      {state.selectedLogs.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={shelfStyles.shelfScroll}
          contentContainerStyle={shelfStyles.shelfRow}
        >
          {state.selectedLogs.map((log) => (
            <LoggedSongChip key={log.id} log={log} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function ErrorMessage() {
  const { actionError } = useListeningCalendarContext().state;
  if (!actionError) {
    return null;
  }
  return (
    <Text selectable style={styles.errorText}>
      {actionError}
    </Text>
  );
}

function LogSheetBody({ log }: { log: ListeningLogView }) {
  const { actions } = useListeningCalendarContext();

  return (
    <View style={sheetStyles.content}>
      <View style={sheetStyles.header}>
        <SongArtwork.Card uri={log.song.artworkUrl} />
        <View style={sheetStyles.meta}>
          <Text numberOfLines={1} style={sheetStyles.title}>
            {log.song.title ?? "（曲名なし）"}
          </Text>
          {log.song.artistName ? (
            <Text numberOfLines={1} style={sheetStyles.artist}>
              {log.song.artistName}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={sheetStyles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={actions.writeReviewForActiveLog}
          style={({ pressed }) => [sheetStyles.actionBtn, pressed ? sheetStyles.pressed : null]}
        >
          <Text style={sheetStyles.actionLabel}>この曲の感想を書く</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={actions.removeActiveLog}
          style={({ pressed }) => [sheetStyles.actionBtn, pressed ? sheetStyles.pressed : null]}
        >
          <Text style={sheetStyles.actionDanger}>この日の記録から外す</Text>
        </Pressable>
      </View>
    </View>
  );
}

function LogSheet() {
  const { state, actions } = useListeningCalendarContext();

  // Host で包まない。包むと Host がレイアウトの流れに入り、シートを開くと中身の高さぶん伸びて、後ろの画面を下へ押す。
  // 包まなければ、BottomSheet が自分で position: absolute の Host を作るので、後ろのレイアウトは動かない。
  return (
    <BottomSheet
      isPresented={Boolean(state.activeLog)}
      onDismiss={actions.closeLogSheet}
      showDragIndicator
    >
      {state.activeLog ? (
        // 横幅はシートに合わせ、高さだけ中身に合わせる。matchContents を true にすると横幅も中身に縮み、ボタンが画面の幅に広がらない。
        <RNHostView matchContents={{ vertical: true }}>
          <LogSheetBody log={state.activeLog} />
        </RNHostView>
      ) : null}
    </BottomSheet>
  );
}

/** 上の帯の枠。 */
function Frame({ children }: { children: ReactNode }) {
  return <View style={styles.wrapper}>{children}</View>;
}

export const ListeningCalendar = defineCompound({
  Frame,
  Header,
  CalendarGrid,
  DayShelf,
  ErrorMessage,
  LogSheet,
});

/** 上の帯（月・週・聴いた曲）。 */
export function ListeningCalendarStrip() {
  return (
    <ListeningCalendar.Frame>
      <ListeningCalendar.Header />
      <ListeningCalendar.CalendarGrid />
      <ListeningCalendar.DayShelf />
      <ListeningCalendar.ErrorMessage />
      <ListeningCalendar.LogSheet />
    </ListeningCalendar.Frame>
  );
}

/**
 * 上の帯から「聴いた曲」を除いたもの。投稿があるときに使う。
 * 「聴いた曲」はチャットのリストの先頭へ移し、投稿を上端へ送ったときに一緒に隠す。
 */
export function ListeningWeekStrip() {
  return (
    <ListeningCalendar.Frame>
      <ListeningCalendar.Header />
      <ListeningCalendar.CalendarGrid />
      <ListeningCalendar.ErrorMessage />
      <ListeningCalendar.LogSheet />
    </ListeningCalendar.Frame>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrapper: {
    paddingHorizontal: theme.space.px16,
    gap: theme.gap.inline,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headingGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  monthHeading: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  monthGrid: {
    gap: theme.gap.tight,
  },
  weekRow: {
    flexDirection: "row",
    gap: theme.gap.tight,
  },
  // 小さなジャケット（corner.artSmall）を inset.snug で囲むため、角丸は 4 + 8 = 12 にする。
  // 高さ 54 は、日付の札（20）とジャケットの行（18）と上下の余白（8 × 2）の和。
  dayCard: {
    flex: 1,
    minHeight: 54,
    borderRadius: theme.corner.artSmall + theme.inset.snug,
    borderCurve: "continuous",
  },
  dayBody: {
    flex: 1,
    padding: theme.inset.snug,
    justifyContent: "space-between",
  },
  dayBodyOutside: {
    opacity: 0.35,
  },
  // 選んだ日の輪。ガラスの縁の光と重ならないよう 1px 内側に引き、角丸もその分だけ小さくして同心にする。
  selectedRing: {
    position: "absolute",
    top: 1,
    right: 1,
    bottom: 1,
    left: 1,
    borderRadius: theme.corner.artSmall + theme.inset.snug - 1,
    borderCurve: "continuous",
    borderWidth: 1.5,
    borderColor: theme.colors.text,
  },
  dayTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dayWeekday: {
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
    fontWeight: "600",
  },
  dayBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: theme.corner.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.px2,
  },
  dayBadgeToday: {
    backgroundColor: theme.colors.text,
  },
  dayNumber: {
    color: theme.colors.text,
    ...theme.typography.text.caption2,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  dayNumberToday: {
    color: theme.colors.bg,
  },
  dayArtRow: {
    height: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.px2,
  },
  miniCover: {
    width: 18,
    height: 18,
    borderRadius: theme.corner.artSmall,
    borderCurve: "continuous",
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: theme.corner.full,
    backgroundColor: theme.colors.primary,
  },
  extraCount: {
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.caption2,
  },
}));

/** その日に聴いた曲の枠（DayShelf）と、中の曲のチップ。 */
const shelfStyles = StyleSheet.create((theme) => ({
  // ガラスにせず、日付のカード（dayCard）と同じ不透明な面と枠線にする。
  dayShelfCard: {
    borderRadius: theme.corner.card,
    borderCurve: "continuous",
    padding: theme.inset.card,
    gap: theme.gap.stack,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  // 横スクロールの領域を枠の左右の余白（inset.card）まで広げ、曲のチップが余白の途中ではなく枠の端で隠れるようにする。
  // 余白は contentContainerStyle の paddingHorizontal で戻すので、スクロールしていないときの位置は変わらない。
  shelfScroll: {
    marginHorizontal: -theme.inset.card,
  },
  dayShelfHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dayShelfTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  dayShelfCount: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  shelfRow: {
    gap: theme.gap.inline,
    paddingHorizontal: theme.inset.card,
  },
  // ジャケット写真（corner.art）を inset.snug で囲むため、角丸は corner.row にする。
  songChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    padding: theme.inset.snug,
    borderRadius: theme.corner.row,
    borderCurve: "continuous",
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    maxWidth: 240,
  },
  songChipPressed: {
    opacity: 0.8,
  },
  songChipMeta: {
    flexShrink: 1,
    gap: theme.space.px2,
  },
  songChipTitle: {
    color: theme.colors.text,
    ...theme.typography.text.caption1,
    fontWeight: "600",
  },
  songChipArtist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
  },
}));

const sheetStyles = StyleSheet.create((theme) => ({
  content: {
    padding: theme.inset.dialog,
    gap: theme.gap.section,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  meta: {
    flex: 1,
    gap: theme.space.px2,
  },
  title: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  artist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  actions: {
    gap: theme.gap.inline,
  },
  // ログインの画面のボタンと同じ高さ 52・角丸 corner.control に揃え、上下の余白は持たない。
  actionBtn: {
    height: 52,
    borderRadius: theme.corner.control,
    borderCurve: "continuous",
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.78,
  },
  actionLabel: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  actionDanger: {
    color: theme.colors.danger,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
}));
