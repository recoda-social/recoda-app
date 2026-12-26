import type { PostView } from "app-core";
import { createCompoundContext, defineCompound } from "compound";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { keepPhrases } from "@/lib/budoux.ts";
import { haptics } from "@/lib/haptics.ts";
import { usePreviewAudio } from "@/providers/PreviewAudioProvider.tsx";
import type { PreviewTrack } from "@/providers/PreviewAudioProvider.tsx";
import { SongArtwork } from "./song-artwork.tsx";

type PostCardState = {
  post: PostView;
};

type PostCardActions = {
  onPress?: () => void;
  onPressIn?: () => void;
  onLike?: () => void;
  onShare?: () => void;
};

type PostCardContextValue = {
  state: PostCardState;
  actions: PostCardActions;
  meta: Record<string, never>;
};

const [PostCardContext, usePostCard] = createCompoundContext<PostCardContextValue>(
  "PostCard のパーツは PostCard.Root の中で使ってください",
);

function Root({
  post,
  onPress,
  onPressIn,
  onLike,
  onShare,
  children,
}: {
  post: PostView;
  onPress?: () => void;
  onPressIn?: () => void;
  onLike?: () => void;
  onShare?: () => void;
  children: ReactNode;
}) {
  return (
    <PostCardContext
      value={{ state: { post }, actions: { onPress, onPressIn, onLike, onShare }, meta: {} }}
    >
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        style={({ pressed }) => [styles.card, pressed && onPress ? styles.cardPressed : null]}
      >
        {children}
      </Pressable>
    </PostCardContext>
  );
}

/** 曲の行。children は行の右端に並べる（PlayButton など）。 */
function SongHeader({ children }: { children?: ReactNode }) {
  const { post } = usePostCard().state;
  const song = post.song;

  return (
    <View style={styles.songRow}>
      <SongArtwork.Thumb uri={song?.artworkUrl} />
      <View style={styles.songMeta}>
        <Text numberOfLines={1} style={styles.songTitle}>
          {song?.title ?? "（曲名なし）"}
        </Text>
        <Text numberOfLines={1} style={styles.songArtist}>
          {song?.artistName ?? ""}
        </Text>
      </View>
      {post.visibility === "private" ? (
        <View style={styles.privateBadge}>
          <Text style={styles.privateBadgeText}>非公開</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/**
 * 曲を流すボタン。SongHeader の children に置く。流した曲は、タブバーのアクセサリー（NowPlayingAccessory）に出る。
 * Apple Music と連携していれば初めからフル再生し、していなければ試聴を流す。
 * 流せる音源がまだない（track がない、試聴の URL がなく連携もしていない）ときは出さない。もう一度押すと一時停止する。
 */
function PlayButton({ track }: { track: PreviewTrack | undefined }) {
  const { state, actions } = usePreviewAudio();
  const { theme } = useUnistyles();
  if (!track || !actions.canPlay(track)) {
    return null;
  }
  const playing = state.isPlaying && state.track?.id === track.id;
  const what = actions.playsFull(track) ? "" : "の試聴";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        playing ? `「${track.title}」${what}を一時停止` : `「${track.title}」${what}を再生`
      }
      hitSlop={8}
      onPress={() => {
        haptics.selection();
        actions.playTrack(track);
      }}
      style={({ pressed }) => [styles.playButton, pressed ? styles.playButtonPressed : null]}
    >
      <SymbolView
        name={playing ? "pause.circle.fill" : "play.circle.fill"}
        tintColor={theme.colors.text}
        size={30}
      />
    </Pressable>
  );
}

function Body({ maxLines }: { maxLines?: number }) {
  const { post } = usePostCard().state;
  return (
    <Text selectable numberOfLines={maxLines} style={styles.body}>
      {keepPhrases(post.content)}
    </Text>
  );
}

function Footer() {
  const { post } = usePostCard().state;
  const { onLike, onShare } = usePostCard().actions;
  const { theme } = useUnistyles();

  return (
    <View style={styles.footer}>
      <Text style={styles.author}>{post.author.name}</Text>
      <View style={styles.footerActions}>
        {onLike ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="いいね"
            hitSlop={8}
            onPress={() => {
              haptics.impactLight();
              onLike();
            }}
            style={styles.actionButton}
          >
            <SymbolView
              name={post.likedByMe ? "heart.fill" : "heart"}
              tintColor={post.likedByMe ? theme.colors.danger : theme.colors.muted}
              size={16}
            />
            <Text style={styles.count}>{post.likeCount}</Text>
          </Pressable>
        ) : null}
        {onShare ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="共有"
            hitSlop={8}
            onPress={() => {
              haptics.selection();
              onShare();
            }}
            style={styles.actionButton}
          >
            <SymbolView name="square.and.arrow.up" tintColor={theme.colors.muted} size={16} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export const PostCard = defineCompound({
  Root,
  SongHeader,
  PlayButton,
  Body,
  Footer,
});

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.corner.card,
    borderCurve: "continuous",
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.inset.card,
    gap: theme.gap.stack,
  },
  cardPressed: {
    backgroundColor: theme.colors.hover,
  },
  songRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  songMeta: {
    flex: 1,
    gap: theme.space.px2,
  },
  songTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  songArtist: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  privateBadge: {
    backgroundColor: theme.colors.highlight,
    paddingHorizontal: theme.space.px8,
    paddingVertical: theme.space.px2,
    borderRadius: theme.corner.full,
  },
  privateBadgeText: {
    color: theme.colors.muted,
    ...theme.typography.text.caption2,
    fontWeight: "500",
  },
  // 押せる範囲を 32 四方にそろえ、hitSlop で 48 四方まで広げる。
  playButton: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  playButtonPressed: {
    opacity: 0.6,
  },
  body: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  author: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  // 押せる範囲を広げる actionButton の余白（4）が間隔に足されるため、間隔は gap.inline にする。
  footerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
  },
  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.tight,
    padding: theme.space.px4,
  },
  count: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
    fontVariant: ["tabular-nums"],
  },
}));
