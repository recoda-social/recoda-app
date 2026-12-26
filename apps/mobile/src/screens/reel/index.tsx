import type { ReelPost } from "app-core/playback";
import { FALLBACK_COLORS } from "app-core/playback";
import { defineCompound } from "compound";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { keepPhrases } from "@/lib/budoux.ts";
import { haptics } from "@/lib/haptics.ts";
import { REEL_ARTWORK_PX, reelArtworkUrl } from "./artwork.ts";
import { ReelContext, useReelContext } from "./ReelContext.ts";
import { useReelAudio } from "./use-reel-audio.ts";
import { useReelLike } from "./use-reel-like.ts";
import { useSimilarReel } from "./use-similar-reel.ts";

/** 最後の感想の先へ、これだけ引っ張って離したらチャットへ戻る。 */
const CLOSE_PULL_PX = 64;

/** 色に透明度を足す。#rrggbb に 2 桁の 16 進を付ける。 */
function withAlpha(hex: string, alpha: number): string {
  const value = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `${hex}${value}`;
}

/**
 * リールの画面の状態（いまのスライド、見たスライド）を持ち、パーツに渡す。
 * あわせて、スライドが替わったら曲を替え、試聴が終わったら次へ送る（web の PosterReelRoot と同じ）。
 */
function ReelProvider({ postId, children }: { postId: string; children: ReactNode }) {
  const router = useRouter();
  const { reelPosts, isPending } = useSimilarReel(postId);
  const { height } = useWindowDimensions();
  const scrollRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const reduce = useReducedMotion();

  const goNext = useCallback(() => {
    if (active >= reelPosts.length - 1) {
      return;
    }
    scrollRef.current?.scrollTo({ y: (active + 1) * height, animated: !reduce });
  }, [active, height, reduce, reelPosts.length]);

  const { muted, toggleMute } = useReelAudio(reelPosts[active]?.previewUrl ?? null, goNext);

  // スライドが替わったら、軽く振動させ、見たスライドに加える。
  const changeActive = (index: number) => {
    setActive(index);
    setSeen((prev) => (prev.has(index) ? prev : new Set([...prev, index])));
    if (index > 0) {
      haptics.selection();
    }
  };

  return (
    <ReelContext
      value={{
        state: {
          posts: reelPosts,
          isLoading: isPending,
          active,
          seen,
          muted,
        },
        actions: { close: () => router.back(), toggleMute, setActive: changeActive },
        meta: { scrollRef, slideHeight: height },
      }}
    >
      {children}
    </ReelContext>
  );
}

/** 画面全体。いま見ている感想のジャケットの色で塗る。 */
function Frame({ children }: { children: ReactNode }) {
  const { posts, active } = useReelContext().state;
  const colors = posts[active]?.colors ?? FALLBACK_COLORS;
  return <View style={[styles.frame, { backgroundColor: colors.pop }]}>{children}</View>;
}

function useInk() {
  const { posts, active } = useReelContext().state;
  return (posts[active]?.colors ?? FALLBACK_COLORS).ink;
}

/** 上の帯。閉じるボタン・位置・音のボタンを並べる。 */
function Chrome({ children }: { children: ReactNode }) {
  return (
    <View pointerEvents="box-none" style={styles.chrome}>
      {children}
    </View>
  );
}

/** 上の帯の丸いボタンの見た目。文字色に合わせた薄い円を敷く。 */
function useRoundButtonStyle() {
  const ink = useInk();
  return { ink, background: withAlpha(ink, 0.12) };
}

function CloseButton() {
  const { close } = useReelContext().actions;
  const { ink, background } = useRoundButtonStyle();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="チャットに戻る"
      onPress={close}
      style={({ pressed }) => [
        styles.roundButton,
        { backgroundColor: background },
        pressed ? styles.roundButtonPressed : null,
      ]}
    >
      <SymbolView name="xmark" tintColor={ink} size={18} weight="semibold" />
    </Pressable>
  );
}

function Count() {
  const { posts, active } = useReelContext().state;
  const ink = useInk();
  if (posts.length === 0) {
    return <View style={styles.countSpacer} />;
  }
  return <Text style={[styles.count, { color: ink }]}>{`${active + 1} / ${posts.length}`}</Text>;
}

function MuteButton() {
  const { state, actions } = useReelContext();
  const { ink, background } = useRoundButtonStyle();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={state.muted ? "音を出す" : "音を消す"}
      accessibilityState={{ selected: state.muted }}
      onPress={actions.toggleMute}
      style={({ pressed }) => [
        styles.roundButton,
        { backgroundColor: background },
        pressed ? styles.roundButtonPressed : null,
      ]}
    >
      <SymbolView
        name={state.muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
        tintColor={ink}
        size={18}
        weight="semibold"
      />
    </Pressable>
  );
}

/** いいね。押したらすぐ切り替え、失敗したら元に戻す。 */
function LikeButton({ post }: { post: ReelPost }) {
  const like = useReelLike(post);
  const ink = post.colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={like.liked ? "いいねを取り消す" : "いいね"}
      accessibilityState={{ selected: like.liked }}
      onPress={like.toggle}
      style={({ pressed }) => [styles.action, pressed ? styles.actionPressed : null]}
    >
      <SymbolView name={like.liked ? "heart.fill" : "heart"} tintColor={ink} size={26} />
      {like.count > 0 ? (
        <Text style={[styles.actionCount, { color: ink }]}>{like.count}</Text>
      ) : null}
    </Pressable>
  );
}

/**
 * 一度画面に入ったら出す動き。ステッカーは貼られるように少し行き過ぎて戻り、文字は下から入る（はね返らせない）。
 * 動きを減らす設定では、位置を動かさずに薄く出す。
 */
function useRevealStyle(seen: boolean, kind: "sticker" | "text", delay: number) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(seen ? 1 : 0);
  useEffect(() => {
    if (!seen) {
      return;
    }
    const easing = kind === "sticker" ? Easing.out(Easing.back(1.6)) : Easing.out(Easing.cubic);
    progress.value = withDelay(delay, withTiming(1, { duration: reduce ? 150 : 300, easing }));
  }, [seen, kind, delay, progress, reduce]);

  return useAnimatedStyle(() => {
    const p = progress.value;
    const opacity = Math.min(1, p * 1.15);
    if (reduce) {
      return { opacity };
    }
    if (kind === "sticker") {
      return {
        opacity,
        transform: [{ rotate: `${-4 - 2 * (1 - p)}deg` }, { scale: 0.7 + 0.3 * p }],
      };
    }
    return { opacity, transform: [{ translateY: 16 * (1 - p) }] };
  });
}

function Slide({ post, index }: { post: ReelPost; index: number }) {
  const { state, meta } = useReelContext();
  const { width } = useWindowDimensions();
  const seen = state.seen.has(index);
  const ink = post.colors.ink;
  const stickerStyle = useRevealStyle(seen, "sticker", 0);
  const quoteStyle = useRevealStyle(seen, "text", 100);
  const footStyle = useRevealStyle(seen, "text", 140);
  const quoteSize = Math.max(21, Math.min(30, width * 0.056));

  return (
    <View style={[styles.slide, { height: meta.slideHeight, backgroundColor: post.colors.pop }]}>
      <View style={[styles.body, { width: Math.min(width - 48, 560) }]}>
        <Animated.View
          style={[
            styles.sticker,
            { borderColor: ink, boxShadow: `6px 6px 0 ${ink}` },
            stickerStyle,
          ]}
        >
          <Image
            source={{ uri: reelArtworkUrl(post.song.artworkUrl, REEL_ARTWORK_PX) }}
            accessibilityLabel={`${post.song.title} のジャケット`}
            style={styles.stickerImage}
            contentFit="cover"
          />
        </Animated.View>
        <Animated.Text
          style={[
            styles.quote,
            { color: ink, fontSize: quoteSize, lineHeight: quoteSize * 1.5 },
            quoteStyle,
          ]}
        >
          {keepPhrases(post.content)}
        </Animated.Text>
        <Animated.View style={[styles.foot, { borderTopColor: ink }, footStyle]}>
          <View style={styles.song}>
            <Text numberOfLines={1} style={[styles.songTitle, { color: ink }]}>
              {post.song.title}
            </Text>
            <Text numberOfLines={1} style={[styles.songArtist, { color: ink }]}>
              {post.song.artistName}
            </Text>
          </View>
          <Text style={[styles.author, { color: ink }]}>{post.authorName}</Text>
        </Animated.View>
      </View>
      <View style={styles.actions}>
        <LikeButton post={post} />
      </View>
    </View>
  );
}

/** 感想を 1 枚ずつ縦に送るスクローラー。最後の感想の先へ引っ張って離すと、チャットへ戻る。 */
function Slides() {
  const { state, actions, meta } = useReelContext();
  const { slideHeight } = meta;

  if (state.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={FALLBACK_COLORS.ink} />
      </View>
    );
  }
  if (state.posts.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>表示できる似た感想がありません</Text>
      </View>
    );
  }

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.y / slideHeight);
    const clamped = Math.max(0, Math.min(state.posts.length - 1, index));
    if (clamped !== state.active) {
      actions.setActive(clamped);
    }
  };
  const onScrollEndDrag = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const lastOffset = (state.posts.length - 1) * slideHeight;
    if (event.nativeEvent.contentOffset.y > lastOffset + CLOSE_PULL_PX) {
      actions.close();
    }
  };

  return (
    <ScrollView
      ref={meta.scrollRef}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onScrollEndDrag={onScrollEndDrag}
      contentInsetAdjustmentBehavior="never"
    >
      {state.posts.map((post, index) => (
        <Slide key={post.id} post={post} index={index} />
      ))}
    </ScrollView>
  );
}

function Chevron({ color }: { color: string }) {
  const reduce = useReducedMotion();
  const offset = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      return;
    }
    offset.value = withRepeat(
      withSequence(
        withTiming(-5, { duration: 800, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 800, easing: Easing.out(Easing.cubic) }),
      ),
      -1,
    );
  }, [offset, reduce]);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }, { rotate: "225deg" }],
  }));
  return <Animated.View style={[styles.chevron, { borderColor: color }, animatedStyle]} />;
}

/** 下の案内。最後の感想では、チャットへ戻る送り方を出す。 */
function Hint() {
  const { posts, active, seen } = useReelContext().state;
  const ink = useInk();
  if (posts.length === 0) {
    return null;
  }
  const atEnd = active === posts.length - 1;
  const gone = !atEnd && seen.size > 1;
  return (
    <View pointerEvents="none" style={[styles.hint, { opacity: gone ? 0 : 0.8 }]}>
      <Text style={[styles.hintText, { color: ink }]}>
        {atEnd ? "上にスワイプでチャットに戻る" : "上にスワイプで次の感想"}
      </Text>
      <Chevron color={ink} />
    </View>
  );
}

const Reel = defineCompound({
  Provider: ReelProvider,
  Frame,
  Chrome,
  CloseButton,
  Count,
  MuteButton,
  Slides,
  Hint,
});

/**
 * 似た感想を 1 枚ずつ縦に送って見る画面（web の PosterReel と同じ作り）。
 * 画面全体をジャケットの色 1 色で塗り、感想を特大の文字で載せる。見ている感想の曲の試聴を流し、流れ終わったら次へ送る。
 */
export function ReelScreen({ postId }: { postId: string }) {
  return (
    <Reel.Provider postId={postId}>
      <Reel.Frame>
        <Reel.Slides />
        <Reel.Chrome>
          <Reel.CloseButton />
          <Reel.Count />
          <Reel.MuteButton />
        </Reel.Chrome>
        <Reel.Hint />
      </Reel.Frame>
    </Reel.Provider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  frame: {
    flex: 1,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    color: FALLBACK_COLORS.ink,
    ...theme.typography.text.subheadline,
  },
  chrome: {
    position: "absolute",
    right: theme.space.px16,
    left: theme.space.px16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    top: rt.insets.top + theme.space.px12,
  },
  roundButton: {
    width: 40,
    height: 40,
    borderRadius: theme.corner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  roundButtonPressed: {
    transform: [{ scale: 0.94 }],
  },
  count: {
    ...theme.typography.text.footnote,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
    opacity: 0.85,
  },
  countSpacer: {
    flex: 1,
  },
  slide: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  body: {
    gap: theme.space.px20,
  },
  sticker: {
    width: 112,
    height: 112,
    borderWidth: 4,
    borderRadius: theme.radius.r4,
    borderCurve: "continuous",
  },
  stickerImage: {
    flex: 1,
  },
  quote: {
    fontWeight: "800",
    letterSpacing: -0.25,
  },
  foot: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: theme.gap.stack,
    paddingTop: theme.space.px16,
    // 右下のいいねの列と重ならないよう、右で止める。
    marginRight: 44,
    borderTopWidth: 3,
  },
  song: {
    flexShrink: 1,
    minWidth: 0,
  },
  songTitle: {
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  songArtist: {
    ...theme.typography.text.caption1,
    fontWeight: "600",
    opacity: 0.75,
  },
  author: {
    flexShrink: 0,
    ...theme.typography.text.footnote,
    fontWeight: "800",
  },
  actions: {
    position: "absolute",
    right: theme.space.px4,
    bottom: rt.insets.bottom + theme.space.px24,
  },
  action: {
    width: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  actionPressed: {
    transform: [{ scale: 0.9 }],
  },
  actionCount: {
    marginTop: -2,
    ...theme.typography.text.caption2,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  hint: {
    position: "absolute",
    right: 0,
    left: 0,
    alignItems: "center",
    bottom: rt.insets.bottom + theme.space.px20,
  },
  hintText: {
    ...theme.typography.text.footnote,
    fontWeight: "600",
  },
  chevron: {
    width: 10,
    height: 10,
    marginTop: theme.space.px8,
    borderRightWidth: 2,
    borderBottomWidth: 2,
  },
}));
