import { Image } from "expo-image";
import { useNavigation, useRouter } from "expo-router";
import type { AppleSong, PostView } from "app-core";
import type { ReelPost } from "app-core/playback";
import { defineCompound } from "compound";
import { useCallback } from "react";
import type { ReactNode } from "react";
import { AppState, Keyboard, Text, View } from "react-native";
import Animated, { withDelay, withTiming } from "react-native-reanimated";
import type { EntryExitAnimationFunction } from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { PostCard } from "@/components/post-card.tsx";
import { usePostNavigation } from "@/lib/use-post-navigation.ts";
import type { PreviewTrack } from "@/providers/PreviewAudioProvider.tsx";
import { markReelVisited, useReelVisited } from "@/screens/reel/reel-visits.ts";
import { useSimilarReel } from "@/screens/reel/use-similar-reel.ts";
import recodaIcon from "../../../assets/images/recoda-icon.png";
import { useChatFeed } from "./ChatFeedContext.ts";
import { ChatTurnContext, useChatTurn } from "./ChatTurnContext.ts";
import { useChatWorkspaceContext } from "./ChatWorkspaceContext.ts";
import { ResultDeck } from "./ResultDeck.tsx";
import { SearchingNotes } from "./SearchingNotes.tsx";
import type { MobileChatTurn } from "./use-chat-workspace.ts";

const ENTER_MS = 220;
// 似た感想のカードを、上から少しずつずらして出す（web の stagger0〜3）。
const STAGGER_MS: ReadonlyArray<number> = [0, 50, 90, 120];
const EMPTY_META: Record<string, never> = {};

/** 返信が下から少し上がって入る（web の turnEnter）。 */
const replyEntering: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 10 }] },
    animations: {
      opacity: withTiming(1, { duration: ENTER_MS }),
      transform: [{ translateY: withTiming(0, { duration: ENTER_MS }) }],
    },
  };
};

/** 似た感想のカードが、少し下から少し小さく入る（web の similarCardEnter）。 */
function cardEntering(delay: number): EntryExitAnimationFunction {
  return () => {
    "worklet";
    return {
      initialValues: { opacity: 0, transform: [{ translateY: 8 }, { scale: 0.985 }] },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: ENTER_MS })),
        transform: [
          { translateY: withDelay(delay, withTiming(0, { duration: ENTER_MS })) },
          { scale: withDelay(delay, withTiming(1, { duration: ENTER_MS })) },
        ],
      },
    };
  };
}

/**
 * 似た感想の ID ごとの曲。試聴の URL か Apple Music の曲の ID があるものだけ入れる。
 * 流せるか（試聴があるか、連携していてフル再生できるか）は、再生ボタンが決める。
 */
function toPreviewTracks(
  reelPosts: ReadonlyArray<ReelPost>,
  posts: ReadonlyArray<PostView>,
  catalogSongs: ReadonlyMap<string, AppleSong>,
): ReadonlyMap<string, PreviewTrack> {
  const appleSongIds = new Map<string, string>();
  for (const post of posts) {
    if (post.song?.appleSongId) {
      appleSongIds.set(post.id, post.song.appleSongId);
    }
  }
  const tracks = new Map<string, PreviewTrack>();
  for (const post of reelPosts) {
    const appleSongId = appleSongIds.get(post.id) ?? null;
    if (post.previewUrl || appleSongId) {
      tracks.set(post.id, {
        id: post.id,
        title: post.song.title,
        artistName: post.song.artistName,
        artworkUrl: post.song.artworkUrl,
        previewUrl: post.previewUrl,
        appleSongId,
        catalogSong: catalogSongs.get(post.id) ?? null,
      });
    }
  }
  return tracks;
}

/**
 * 投稿と返信の 1 組の状態を持つ。似た感想はここで 1 度だけ読み、投稿の音符と返信の両方へ渡す。
 * リールは、一度開いたらもう自動では開かない（web の ReelProvider の visited と同じ）。
 */
function Provider({ turn, children }: { turn: MobileChatTurn; children: ReactNode }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { inputRef } = useChatWorkspaceContext().meta;
  const postId = turn.post.id;
  // 保存中の投稿は ID が仮なので、似た感想を読まない（読まない間は searching のまま音符を流す）。
  const similar = useSimilarReel(turn.pending ? "" : postId);
  const visited = useReelVisited(postId);

  const openReel = useCallback(() => {
    markReelVisited(postId);
    router.push({ pathname: "/reel/[postId]", params: { postId } });
  }, [postId, router]);

  const openReelIfIdle = useCallback(() => {
    const busy =
      Keyboard.isVisible() ||
      inputRef.current?.isFocused() === true ||
      AppState.currentState !== "active" ||
      // 別のタブや画面へ移っていたら、そこへリールを重ねない。
      !navigation.isFocused();
    if (!busy) {
      openReel();
    }
  }, [inputRef, navigation, openReel]);

  return (
    <ChatTurnContext
      value={{
        state: {
          post: turn.post,
          pending: turn.pending,
          songTitle: turn.post.song?.title ?? "（曲名なし）",
          searching: similar.isPending,
          similarPosts: similar.posts,
          reelPosts: similar.reelPosts,
          previewTracks: toPreviewTracks(similar.reelPosts, similar.posts, similar.catalogSongs),
          error: similar.error,
          autoOpen: !visited,
          showList: similar.posts.length > 0 && (similar.reelPosts.length === 0 || visited),
        },
        actions: { openReel, openReelIfIdle },
        meta: EMPTY_META,
      }}
    >
      {children}
    </ChatTurnContext>
  );
}

/** 組の枠。 */
function Frame({ children }: { children: ReactNode }) {
  return <View style={styles.turn}>{children}</View>;
}

/** 自分の投稿。似た感想を探しているあいだ、周りから音符を流して返信へ集める。 */
function UserPost() {
  const { openPost, prefetchPost } = usePostNavigation();
  const { post, pending, searching } = useChatTurn().state;
  const { noteGlyphs } = useChatFeed().state;
  return (
    <SearchingNotes.Provider active={searching} glyphs={noteGlyphs}>
      <SearchingNotes.Frame>
        <SearchingNotes.Overlay />
        <PostCard.Root
          post={post}
          // 保存が終わるまでは詳細の画面がないので開かない。
          onPress={pending ? undefined : () => openPost(post.id)}
          onPressIn={pending ? undefined : () => prefetchPost(post.id)}
        >
          <PostCard.SongHeader />
          <PostCard.Body />
        </PostCard.Root>
      </SearchingNotes.Frame>
    </SearchingNotes.Provider>
  );
}

/** 返信の枠。左に recoda のアイコンを置き、下から少し上がって入る。 */
function Reply({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={replyEntering} style={styles.reply}>
      <Image source={recodaIcon} style={styles.botBadge} contentFit="cover" />
      <View style={styles.replyBody}>{children}</View>
    </Animated.View>
  );
}

function Lead() {
  const { songTitle, searching, similarPosts } = useChatTurn().state;
  return (
    <Text style={styles.lead}>
      「{songTitle}」の感想を投稿しました。
      {searching
        ? "近い感覚の曲を探しています…"
        : similarPosts.length > 0
          ? "似た感覚の感想が見つかりました。"
          : "まだ近い感想は見つかりませんでした。"}
    </Text>
  );
}

function ErrorMessage() {
  const { error } = useChatTurn().state;
  if (!error) {
    return null;
  }
  return (
    <Text selectable style={styles.errorText}>
      {error}
    </Text>
  );
}

/** 結果のジャケット。似た感想を受け取り、リールで見せられる感想があるときだけ出す。 */
function Deck() {
  const { searching, reelPosts } = useChatTurn().state;
  if (searching || reelPosts.length === 0) {
    return null;
  }
  return <ResultDeck />;
}

function SimilarPostItem({ index, children }: { index: number; children: ReactNode }) {
  const delay = STAGGER_MS[Math.min(index, STAGGER_MS.length - 1)] ?? 0;
  return <Animated.View entering={cardEntering(delay)}>{children}</Animated.View>;
}

/** 似た感想の一覧。1 枚ずつ少しずらして入る。 */
function SimilarList() {
  const { openPost, prefetchPost } = usePostNavigation();
  const { showList, similarPosts, previewTracks } = useChatTurn().state;
  if (!showList) {
    return null;
  }
  return (
    <View style={styles.similarList}>
      {similarPosts.map((post, index) => (
        <SimilarPostItem key={post.id} index={index}>
          <PostCard.Root
            post={post}
            onPress={() => openPost(post.id)}
            onPressIn={() => prefetchPost(post.id)}
          >
            <PostCard.SongHeader>
              <PostCard.PlayButton track={previewTracks.get(post.id)} />
            </PostCard.SongHeader>
            <PostCard.Body />
            <PostCard.Footer />
          </PostCard.Root>
        </SimilarPostItem>
      ))}
    </View>
  );
}

/** 投稿と返信の 1 組のパーツ。ChatTurn.Provider の中で組み合わせる。 */
const ChatTurn = defineCompound({
  Provider,
  Frame,
  UserPost,
  Reply,
  Lead,
  ErrorMessage,
  Deck,
  SimilarList,
});

/** 投稿への返信の中身（web の AssistantSimilarReplyContent と同じ並び）。 */
function SimilarReply() {
  return (
    <ChatTurn.Reply>
      <ChatTurn.Lead />
      <ChatTurn.ErrorMessage />
      <ChatTurn.Deck />
      <ChatTurn.SimilarList />
    </ChatTurn.Reply>
  );
}

/** 投稿と返信の 1 組。 */
export function ChatTurnItem({ turn }: { turn: MobileChatTurn }) {
  return (
    <ChatTurn.Provider turn={turn}>
      <ChatTurn.Frame>
        <ChatTurn.UserPost />
        <SimilarReply />
      </ChatTurn.Frame>
    </ChatTurn.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  // 組の中（投稿と返信）は、組と組の間（ChatFeed の listContent の gap）より狭くする。
  turn: {
    gap: theme.gap.section,
  },
  reply: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.gap.stack,
  },
  botBadge: {
    width: 32,
    height: 32,
    borderRadius: theme.corner.art,
    borderCurve: "continuous",
  },
  replyBody: {
    flex: 1,
    minWidth: 0,
    gap: theme.gap.stack,
    paddingTop: theme.space.px4,
  },
  lead: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
  },
  similarList: {
    gap: theme.gap.stack,
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.caption1,
  },
}));
