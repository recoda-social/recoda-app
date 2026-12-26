import { LegendList } from "@legendapp/list/react-native";
import { defineCompound } from "compound";
import { Stack } from "expo-router/stack";
import type { ReactNode } from "react";
import { ActivityIndicator, Modal, RefreshControl, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  GlassActionButton,
  GlassCloseButton,
  GlassIconButton,
  GlassProminentButton,
} from "@/components/liquid-glass/index.ts";
import { usePostNavigation } from "@/lib/use-post-navigation.ts";
import { BlindCdEnvelopeCard } from "./BlindCdEnvelopeCard.tsx";
import { BlindCdStage } from "./blind-cd-stage.tsx";
import { DiscoverContext, useDiscoverContext } from "./DiscoverContext.ts";
import { useDiscover } from "./use-discover.ts";

function DiscoverProvider({ children }: { children: ReactNode }) {
  const discover = useDiscover();
  const navigation = usePostNavigation();

  // 開封すると感想が読めて、詳細へ進めるようになる。そこで詳細を先に読んでおく。
  const unsealFocused = () => {
    discover.unsealFocused();
    if (discover.focusedPost) {
      navigation.prefetchPost(discover.focusedPost.id);
    }
  };

  const openFocusedDetail = () => {
    const id = discover.focusedPost?.id;
    discover.closeFocused();
    if (id) {
      navigation.openPost(id);
    }
  };

  return (
    <DiscoverContext
      value={{
        state: {
          posts: discover.posts,
          isLoading: discover.isLoading,
          isRefreshing: discover.isRefreshing,
          error: discover.error,
          focusedPost: discover.focusedPost,
          focusedUnsealed: discover.focusedUnsealed,
          muted: discover.muted,
        },
        actions: {
          openPost: discover.openPost,
          closeFocused: discover.closeFocused,
          unsealFocused,
          openFocusedDetail,
          shuffle: discover.shuffle,
          retry: discover.retry,
          toggleMute: discover.toggleMute,
        },
        meta: {},
      }}
    >
      {children}
    </DiscoverContext>
  );
}

function FeedEmpty() {
  const { state, actions } = useDiscoverContext();

  if (state.isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="rgba(245, 240, 234, 0.65)" />
      </View>
    );
  }

  if (state.error) {
    return (
      <View style={styles.centered}>
        <Text selectable style={styles.errorText}>
          {state.error}
        </Text>
        <GlassProminentButton
          label="再読み込み"
          systemImage="arrow.clockwise"
          onPress={actions.retry}
        />
      </View>
    );
  }

  return (
    <View style={styles.centered}>
      <Text style={styles.emptyText}>開封できるブラインド CD がまだありません</Text>
      <GlassActionButton
        label="再読み込み"
        systemImage="arrow.clockwise"
        onPress={actions.shuffle}
      />
    </View>
  );
}

function CardGap() {
  return <View style={styles.cardGap} />;
}

function Feed() {
  const { state, actions } = useDiscoverContext();

  return (
    <LegendList
      style={styles.screen}
      data={state.posts}
      keyExtractor={(item) => item.id}
      recycleItems
      contentInsetAdjustmentBehavior="automatic"
      renderItem={({ item }) => (
        <BlindCdEnvelopeCard post={item} onPress={() => actions.openPost(item.id)} />
      )}
      ListEmptyComponent={<FeedEmpty />}
      ItemSeparatorComponent={CardGap}
      refreshControl={
        <RefreshControl
          refreshing={state.isRefreshing}
          onRefresh={actions.shuffle}
          tintColor="rgba(245, 240, 234, 0.7)"
        />
      }
      contentContainerStyle={styles.feedContent}
    />
  );
}

function HeaderChrome() {
  const { state, actions } = useDiscoverContext();

  return (
    <>
      <Stack.Screen
        options={{
          headerTransparent: true,
          headerShadowVisible: false,
          scrollEdgeEffects: { top: "soft" },
          headerTitle: "",
        }}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon="arrow.trianglehead.2.clockwise"
          accessibilityLabel="並び替え"
          onPress={actions.shuffle}
        />
        <Stack.Toolbar.Button
          icon={state.muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
          accessibilityLabel={state.muted ? "効果音をオン" : "効果音をオフ"}
          onPress={actions.toggleMute}
        />
      </Stack.Toolbar>
    </>
  );
}

function FocusModal() {
  const { state, actions } = useDiscoverContext();

  return (
    <Modal
      visible={Boolean(state.focusedPost)}
      animationType="fade"
      presentationStyle="overFullScreen"
      transparent
      onRequestClose={actions.closeFocused}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalHeader}>
          <GlassCloseButton onPress={actions.closeFocused} />
          <GlassIconButton
            systemImage={state.muted ? "speaker.slash.fill" : "speaker.wave.2.fill"}
            accessibilityLabel={state.muted ? "効果音をオン" : "効果音をオフ"}
            onPress={actions.toggleMute}
          />
        </View>

        {state.focusedPost ? (
          <View style={styles.modalCenter}>
            <Discover.Stage />
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const Discover = defineCompound({
  Provider: DiscoverProvider,
  Feed,
  HeaderChrome,
  FocusModal,
  Stage: BlindCdStage,
});

export function DiscoverScreen() {
  return (
    <Discover.Provider>
      {/* ScrollView/LegendList を画面直下の最初の子として常時マウントし、iOS 26 ネイティブ .soft scrollEdgeEffect を確実に連動させる */}
      <Discover.Feed />
      <Discover.HeaderChrome />
      <Discover.FocusModal />
    </Discover.Provider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: "#241d1c",
  },
  centered: {
    minHeight: 360,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.px24,
    gap: theme.gap.stack,
  },
  emptyText: {
    color: "rgba(245, 240, 234, 0.65)",
    ...theme.typography.text.subheadline,
    textAlign: "center",
  },
  errorText: {
    color: theme.colors.danger,
    ...theme.typography.text.subheadline,
    textAlign: "center",
  },
  feedContent: {
    paddingTop: theme.space.px12,

    paddingBottom: rt.insets.bottom + 110,
  },
  cardGap: {
    height: 36,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "#241d1c",
    paddingTop: rt.insets.top + 8,
    paddingBottom: rt.insets.bottom + 16,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: theme.space.px16,
    zIndex: 10,
  },
  modalCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
}));
