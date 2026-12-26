import { Image } from "expo-image";
import { useEffect, useEffectEvent } from "react";
import { Pressable } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { preloadReelArtworks, REEL_ARTWORK_PX, reelArtworkUrl } from "@/screens/reel/artwork.ts";
import { useChatTurn } from "./ChatTurnContext.ts";

/** ジャケットが出始めてから、いちばん大きく見える（着地する）までの時間。CARD_MS の 1/3。 */
const IMPACT_MS = 140;
const CARD_MS = 420;
/**
 * 3 枚を配る間隔。曲の拍には合わせず、決まった長さにする。
 * MusicKit のコンテンツを他のコンテンツと同期させることは、Apple Developer Program License Agreement 3.3.6(D) で禁じられている。
 */
const STEP_MS = 90;
const DECK_SIZE = 3;
/** 着地のあと、リールへ移るまでの間。曲の拍には合わせない。 */
const GAP_MS = 900;

type CardPose = { x: number; rotate: number; z: number };

// web の ResultDeck の deal0〜deal2 の着地の位置。1 枚目がいちばん手前。
const POSES: ReadonlyArray<CardPose> = [
  { x: 0, rotate: -2, z: 3 },
  { x: 26, rotate: 9, z: 2 },
  { x: -22, rotate: -12, z: 1 },
];

/**
 * 1 枚のジャケット。下から入り、1/3 の位置でいちばん大きくなって着地し、少し縮んで落ち着く。
 * 着地までは一定の速さで入る（linear）。速いまま止まる瞬間が、打ち付けた手応えになる。着地のあとは ease-out で落ち着かせる。
 * 動きを減らす設定では、位置を動かさずに薄く出す。着地の時刻は変えない。
 */
function DealtCard({ uri, pose, delay }: { uri: string; pose: CardPose; delay: number }) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delay,
      withSequence(
        withTiming(1, { duration: IMPACT_MS, easing: Easing.linear }),
        withTiming(2, {
          duration: reduce ? 0 : CARD_MS - IMPACT_MS,
          easing: Easing.out(Easing.cubic),
        }),
      ),
    );
  }, [delay, progress, reduce]);

  const animatedStyle = useAnimatedStyle(() => {
    const p = progress.value;
    if (reduce) {
      return {
        opacity: Math.min(1, p),
        transform: [{ translateX: pose.x }, { rotate: `${pose.rotate}deg` }],
      };
    }
    const enter = Math.min(1, p);
    const scale = p <= 1 ? interpolate(p, [0, 1], [0.86, 1.06]) : interpolate(p, [1, 2], [1.06, 1]);
    return {
      opacity: enter,
      transform: [
        { translateX: pose.x * enter },
        { translateY: 28 * (1 - enter) },
        { rotate: `${pose.rotate * enter}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View style={[styles.card, { zIndex: pose.z }, animatedStyle]}>
      <Image source={{ uri }} style={styles.cardImage} contentFit="cover" />
    </Animated.View>
  );
}

/**
 * 似た感想のジャケットを 3 枚、扇に広げて配る（web の ResultDeck と同じ）。ChatTurn.Provider の中で使う。
 * 初めての結果なら、配り終えて一呼吸おいたところで、そのままリールを開く。押してもリールを開く。
 */
export function ResultDeck() {
  const { state, actions } = useChatTurn();
  const { reelPosts, autoOpen } = state;
  const { openReel, openReelIfIdle } = actions;
  const cards = reelPosts.slice(0, DECK_SIZE);
  const openIfIdle = useEffectEvent(openReelIfIdle);

  // リールのジャケットも、配っているあいだに読み込んでおく。
  useEffect(() => {
    preloadReelArtworks(reelPosts.map((post) => post.song.artworkUrl));
  }, [reelPosts]);

  // 奥のジャケットから配り、いちばん手前（1 件目）が着地した一呼吸あとにリールを開く。
  const lastDelay = (cards.length - 1) * STEP_MS;
  useEffect(() => {
    if (!autoOpen) {
      return;
    }
    const timer = setTimeout(openIfIdle, lastDelay + CARD_MS + GAP_MS);
    return () => clearTimeout(timer);
  }, [autoOpen, lastDelay]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`似た感覚の感想 ${reelPosts.length} 件を、縦スクロールで見る`}
      onPress={openReel}
      style={({ pressed }) => [styles.deck, pressed ? styles.deckPressed : null]}
    >
      {cards.map((post, i) => (
        <DealtCard
          key={post.id}
          uri={reelArtworkUrl(post.song.artworkUrl, REEL_ARTWORK_PX)}
          pose={POSES[i] ?? POSES[0]}
          delay={(cards.length - 1 - i) * STEP_MS}
        />
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  deck: {
    width: 168,
    height: 150,
    marginTop: theme.space.px4,
    marginLeft: theme.space.px8,
  },
  deckPressed: {
    transform: [{ scale: 0.97 }],
  },
  card: {
    position: "absolute",
    top: 10,
    left: 20,
    width: 124,
    height: 124,
    borderRadius: theme.radius.r12,
    borderCurve: "continuous",
    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.12)",
  },
  cardImage: {
    width: 124,
    height: 124,
    borderRadius: theme.radius.r12,
    borderCurve: "continuous",
  },
}));
