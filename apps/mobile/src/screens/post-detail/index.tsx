import { defineCompound } from "compound";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  GlassActionButton,
  GlassDestructiveIconButton,
  GlassIconButton,
} from "@/components/liquid-glass/index.ts";
import { PostCard } from "@/components/post-card.tsx";
import { usePostNavigation } from "@/lib/use-post-navigation.ts";
import { useSignedInUser } from "@/providers/SignedInUser.ts";
import { PostDetailContext, usePostDetailContext } from "./PostDetailContext.ts";
import { usePostDetail } from "./use-post-detail.ts";

function PostDetailProvider({ postId, children }: { postId: string; children: ReactNode }) {
  const { user } = useSignedInUser().state;
  const router = useRouter();
  const navigation = usePostNavigation();
  const detail = usePostDetail(postId);
  const isMine = Boolean(detail.post && user.publicId === detail.post.author.publicId);

  return (
    <PostDetailContext
      value={{
        state: {
          isLoading: detail.isLoading,
          post: detail.post,
          similarPosts: detail.similarPosts,
          similarLoading: detail.similarLoading,
          error: detail.error,
          actionError: detail.actionError,
          isMine,
        },
        actions: {
          goBack: () => router.back(),
          toggleLike: () => void detail.toggleLike(),
          share: () => void detail.share(),
          remove: () => {
            void detail.remove().then((deleted) => {
              if (deleted) {
                router.back();
              }
            });
          },
          openReel: (id) => router.push({ pathname: "/reel/[postId]", params: { postId: id } }),
          openPost: navigation.openPost,
          prefetchPost: navigation.prefetchPost,
        },
        meta: {},
      }}
    >
      {children}
    </PostDetailContext>
  );
}

function BackButton() {
  const { goBack } = usePostDetailContext().actions;
  return <GlassIconButton systemImage="chevron.left" accessibilityLabel="戻る" onPress={goBack} />;
}

function DeleteButton() {
  const { state, actions } = usePostDetailContext();
  if (!state.isMine) {
    return null;
  }
  return (
    <GlassDestructiveIconButton
      systemImage="trash"
      accessibilityLabel="削除"
      onPress={actions.remove}
    />
  );
}

function TopBar({ children }: { children: ReactNode }) {
  return <View style={styles.topRow}>{children}</View>;
}

function MainPost() {
  const { state, actions } = usePostDetailContext();
  if (!state.post) {
    return null;
  }

  return (
    <PostCard.Root
      post={state.post}
      onLike={actions.toggleLike}
      onShare={state.isMine ? actions.share : undefined}
    >
      <PostCard.SongHeader />
      <PostCard.Body />
      <PostCard.Footer />
    </PostCard.Root>
  );
}

function ActionError() {
  const { actionError } = usePostDetailContext().state;
  if (!actionError) {
    return null;
  }
  return (
    <Text selectable style={styles.errorText}>
      {actionError}
    </Text>
  );
}

function SimilarSection() {
  const { state, actions } = usePostDetailContext();
  const { theme } = useUnistyles();
  const postId = state.post?.id;

  return (
    <View style={styles.similarSection}>
      <View style={styles.similarHeader}>
        <Text style={styles.sectionTitle}>似た感想</Text>
        {postId && state.similarPosts.length > 0 ? (
          <GlassActionButton
            label="リールで見る"
            systemImage="play.rectangle"
            size="small"
            onPress={() => actions.openReel(postId)}
          />
        ) : null}
      </View>

      {state.similarLoading ? (
        <ActivityIndicator color={theme.colors.muted} />
      ) : state.similarPosts.length === 0 ? (
        <Text style={styles.mutedText}>似た感想は見つかりませんでした</Text>
      ) : (
        state.similarPosts.map((item) => (
          <PostCard.Root
            key={item.id}
            post={item}
            onPress={() => actions.openPost(item.id)}
            onPressIn={() => actions.prefetchPost(item.id)}
          >
            <PostCard.SongHeader />
            <PostCard.Body maxLines={4} />
            <PostCard.Footer />
          </PostCard.Root>
        ))
      )}
    </View>
  );
}

const PostDetail = defineCompound({
  Provider: PostDetailProvider,
  TopBar,
  BackButton,
  DeleteButton,
  MainPost,
  ActionError,
  SimilarSection,
});

function PostDetailView() {
  const { state } = usePostDetailContext();

  if (!state.post) {
    return (
      <View style={styles.centered}>
        <Text selectable style={styles.errorText}>
          {state.error ?? "投稿が見つかりませんでした"}
        </Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <PostDetail.TopBar>
        <PostDetail.BackButton />
        <PostDetail.DeleteButton />
      </PostDetail.TopBar>
      <PostDetail.MainPost />
      <PostDetail.ActionError />
      <PostDetail.SimilarSection />
    </ScrollView>
  );
}

function PostDetailContent() {
  const { state } = usePostDetailContext();
  const { theme } = useUnistyles();

  if (state.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.colors.muted} />
      </View>
    );
  }

  return <PostDetailView />;
}

export function PostDetailScreen({ postId }: { postId: string }) {
  return (
    <PostDetail.Provider postId={postId}>
      <PostDetailContent />
    </PostDetail.Provider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.bg,
    paddingHorizontal: theme.space.px24,
  },
  content: {
    paddingTop: rt.insets.top + 16,
    paddingBottom: rt.insets.bottom + 32,
    paddingHorizontal: theme.space.px16,
    gap: theme.gap.section,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  similarSection: {
    gap: theme.gap.stack,
  },
  similarHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  mutedText: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.caption1,
  },
}));
