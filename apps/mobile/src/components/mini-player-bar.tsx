import { NativeTabs } from "expo-router/native-tabs";
import { SymbolView } from "expo-symbols";
import { Platform, Pressable, Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  GlassButtonGroup,
  GlassGroupIconButton,
  GlassSurface,
} from "@/components/liquid-glass/index.ts";
import { haptics } from "@/lib/haptics.ts";
import { usePreviewAudio, usePreviewProgress } from "@/providers/PreviewAudioProvider.tsx";
import type { PreviewTrack } from "@/providers/PreviewAudioProvider.tsx";
import { SongArtwork } from "./song-artwork.tsx";

/**
 * iOS 26 以上では、Apple Music と同じく、再生中の曲をタブバーのアクセサリー（UITabBarController の bottomAccessory）に出す。
 * それより前の iOS と Android にはアクセサリーがないため、画面の下に MiniPlayerBar を出す。
 */
const showsNowPlayingInTabBar =
  Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 26;

/**
 * タブバーのアクセサリーの中身。タブバーが広いとき（regular）は曲名・アーティスト名・操作を出し、
 * タブバーが縮んで横に並ぶとき（inline）は曲名と再生ボタンだけを出す。
 * 背景のガラスはシステムが描くため、ここでは GlassSurface を使わない。
 */
export function NowPlayingAccessory() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { state } = usePreviewAudio();

  // 曲がないときは、タブの _layout が bottomAccessoryHidden でアクセサリーごと隠す。
  if (!state.track) {
    return null;
  }

  if (placement === "inline") {
    return <InlineAccessory track={state.track} />;
  }
  return <RegularAccessory track={state.track} />;
}

function RegularAccessory({ track }: { track: PreviewTrack }) {
  return (
    <View style={styles.accessoryRow}>
      <SongArtwork.Accessory uri={track.artworkUrl} />
      <View style={styles.meta}>
        <Text numberOfLines={1} style={styles.accessoryTitle}>
          {track.title}
        </Text>
        <Text numberOfLines={1} style={styles.accessoryArtist}>
          {track.artistName}
        </Text>
      </View>
      <PlayPauseButton />
      <StopButton />
    </View>
  );
}

function InlineAccessory({ track }: { track: PreviewTrack }) {
  return (
    <View style={styles.accessoryRow}>
      <View style={styles.meta}>
        <Text numberOfLines={1} style={styles.accessoryTitle}>
          {track.title}
        </Text>
      </View>
      <PlayPauseButton />
    </View>
  );
}

function PlayPauseButton() {
  const { state, actions } = usePreviewAudio();
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={state.isPlaying ? "一時停止" : "再生"}
      hitSlop={8}
      onPress={() => {
        haptics.selection();
        actions.togglePlay();
      }}
      style={styles.accessoryButton}
    >
      <SymbolView
        name={state.isPlaying ? "pause.fill" : "play.fill"}
        tintColor={theme.colors.text}
        size={20}
      />
    </Pressable>
  );
}

function StopButton() {
  const { actions } = usePreviewAudio();
  const { theme } = useUnistyles();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="閉じる"
      hitSlop={8}
      onPress={() => {
        haptics.selection();
        actions.stop();
      }}
      style={styles.accessoryButton}
    >
      <SymbolView name="xmark" tintColor={theme.colors.text} size={16} />
    </Pressable>
  );
}

/** 再生の進み具合の線。進むたびに描き直すのを、この部品だけにする。 */
function ProgressBar() {
  const { state } = usePreviewProgress();

  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${Math.round(state.progress * 100)}%` }]} />
    </View>
  );
}

/**
 * タブバーのアクセサリーがない環境（iOS 26 より前と Android）で、画面の下に出す再生バー。
 * iOS 26 以上では NowPlayingAccessory が代わりに出るため、何も描かない。
 */
export function MiniPlayerBar() {
  const { state, actions } = usePreviewAudio();

  if (showsNowPlayingInTabBar || !state.track) {
    return null;
  }

  return (
    <GlassSurface.Regular style={styles.container}>
      <View style={styles.row}>
        <SongArtwork.Thumb uri={state.track.artworkUrl} />
        <View style={styles.meta}>
          <Text numberOfLines={1} style={styles.title}>
            {state.track.title}
          </Text>
          <Text numberOfLines={1} style={styles.artist}>
            {state.track.artistName}
          </Text>
        </View>
        <GlassButtonGroup>
          <GlassGroupIconButton
            systemImage={state.isPlaying ? "pause.fill" : "play.fill"}
            accessibilityLabel={state.isPlaying ? "一時停止" : "再生"}
            onPress={actions.togglePlay}
          />
          <GlassGroupIconButton
            systemImage="xmark"
            accessibilityLabel="閉じる"
            onPress={actions.stop}
          />
        </GlassButtonGroup>
      </View>
      <ProgressBar />
    </GlassSurface.Regular>
  );
}

const styles = StyleSheet.create((theme) => ({
  // アクセサリーの高さと角丸はシステムが決める。中身は左右に余白をとり、縦は中央にそろえる。
  accessoryRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    paddingHorizontal: theme.space.px12,
  },
  accessoryTitle: {
    color: theme.colors.text,
    ...theme.typography.text.caption1,
    fontWeight: "600",
  },
  accessoryArtist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  // 押せる範囲を 32 四方にそろえ、hitSlop で 48 四方まで広げる。
  accessoryButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  // ジャケット写真（corner.art）を inset.snug で囲むため、角丸は corner.row にする。
  container: {
    marginHorizontal: theme.space.px16,
    marginBottom: theme.space.px8,
    padding: theme.inset.snug,
    gap: theme.gap.tight,
    borderRadius: theme.corner.row,
    borderCurve: "continuous",
  },
  row: {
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
    fontWeight: "600",
  },
  artist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  progressTrack: {
    height: 2,
    borderRadius: theme.corner.full,
    backgroundColor: theme.colors.border,
  },
  progressFill: {
    height: 2,
    borderRadius: theme.corner.full,
    backgroundColor: theme.colors.primary,
  },
}));
