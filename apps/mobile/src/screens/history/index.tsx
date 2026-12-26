import { LegendList } from "@legendapp/list/react-native";
import { defineCompound } from "compound";
import type { ReactNode } from "react";
import { ActivityIndicator, RefreshControl, Text, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { MiniPlayerBar } from "@/components/mini-player-bar.tsx";
import { PostCard } from "@/components/post-card.tsx";
import { usePostNavigation } from "@/lib/use-post-navigation.ts";
import { useSignedInUser } from "@/providers/SignedInUser.ts";
import type { HistoryListItem } from "./HistoryContext.ts";
import { HistoryContext, useHistoryContext } from "./HistoryContext.ts";
import { useHistory } from "./use-history.ts";

function HistoryProvider({ publicId, children }: { publicId: string; children: ReactNode }) {
  const navigation = usePostNavigation();
  const history = useHistory(publicId);

  const items: Array<HistoryListItem> = history.groups.flatMap((group) => [
    { type: "header" as const, key: `h-${group.dateKey}`, label: group.label },
    ...group.posts.map((post) => ({ type: "post" as const, key: post.id, post })),
  ]);

  return (
    <HistoryContext
      value={{
        state: {
          items,
          isLoading: history.isLoading,
          isRefreshing: history.isRefreshing,
          error: history.error,
        },
        actions: {
          loadMore: history.loadMore,
          refresh: history.refresh,
          openPost: navigation.openPost,
          prefetchPost: navigation.prefetchPost,
        },
        meta: {},
      }}
    >
      {children}
    </HistoryContext>
  );
}

function Feed() {
  const { state, actions } = useHistoryContext();
  const { theme } = useUnistyles();

  if (state.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.colors.muted} />
      </View>
    );
  }

  if (state.error) {
    return (
      <View style={styles.centered}>
        <Text selectable style={styles.errorText}>
          {state.error}
        </Text>
      </View>
    );
  }

  if (state.items.length === 0) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>まだ投稿がありません</Text>
      </View>
    );
  }

  return (
    <LegendList
      data={state.items}
      keyExtractor={(item) => item.key}
      recycleItems
      renderItem={({ item }) =>
        item.type === "header" ? (
          <Text style={styles.sectionHeader}>{item.label}</Text>
        ) : (
          <PostCard.Root
            post={item.post}
            onPress={() => actions.openPost(item.post.id)}
            onPressIn={() => actions.prefetchPost(item.post.id)}
          >
            <PostCard.SongHeader />
            <PostCard.Body maxLines={4} />
          </PostCard.Root>
        )
      }
      onEndReached={actions.loadMore}
      onEndReachedThreshold={0.4}
      refreshControl={
        <RefreshControl
          refreshing={state.isRefreshing}
          onRefresh={actions.refresh}
          tintColor={theme.colors.muted}
        />
      }
      contentContainerStyle={styles.listContent}
    />
  );
}

const History = defineCompound({
  Provider: HistoryProvider,
  Feed,
});

export function HistoryScreen() {
  const { user } = useSignedInUser().state;

  return (
    <History.Provider publicId={user.publicId}>
      <View style={styles.screen}>
        <History.Feed />
        <MiniPlayerBar />
      </View>
    </History.Provider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg,
    paddingTop: rt.insets.top + 8,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.bg,
    paddingHorizontal: theme.space.px24,
  },
  listContent: {
    paddingHorizontal: theme.space.px16,
    gap: theme.gap.stack,
    paddingBottom: rt.insets.bottom + 88,
  },
  sectionHeader: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
    fontWeight: "600",
    // 見出しは上（前の日）を gap.stack + 12 で離し、下（その日の投稿）は gap.stack だけにして、その日の投稿に寄せる。
    marginTop: theme.space.px12,
  },
  emptyText: {
    color: theme.colors.muted,
    ...theme.typography.text.subheadline,
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.subheadline,
    textAlign: "center",
  },
}));
