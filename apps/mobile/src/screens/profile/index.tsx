import type { Me } from "app-core";
import { defineCompound } from "compound";
import { useState } from "react";
import type { ReactNode } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  GlassActionButton,
  GlassButtonGroup,
  GlassDestructiveButton,
  GlassGroupCancelButton,
  GlassGroupProminentButton,
  GlassProminentButton,
  GlassSegmentedControl,
  GlassSurface,
} from "@/components/liquid-glass/index.ts";
import { PostCard } from "@/components/post-card.tsx";
import { SongArtwork } from "@/components/song-artwork.tsx";
import { usePostNavigation } from "@/lib/use-post-navigation.ts";
import { useAuth } from "@/providers/AuthProvider.tsx";
import { useSignedInUser } from "@/providers/SignedInUser.ts";
import { usePreviewAudio } from "@/providers/PreviewAudioProvider.tsx";
import type { ProfileTab } from "./ProfileContext.ts";
import { ProfileContext, useProfileContext } from "./ProfileContext.ts";
import { useProfile } from "./use-profile.ts";

const PROFILE_TABS = [
  { value: "posts" as const, label: "投稿" },
  { value: "songs" as const, label: "好きな曲" },
  { value: "artists" as const, label: "アーティスト" },
];

function ProfileProvider({ user, children }: { user: Me; children: ReactNode }) {
  const { actions: authActions } = useAuth();
  const navigation = usePostNavigation();
  const profileState = useProfile(user.publicId);

  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftBio, setDraftBio] = useState("");

  const profile = profileState.profile;

  const startEditing = () => {
    setDraftName(profile?.name ?? user.name);
    setDraftBio(profile?.bio ?? "");
    setEditing(true);
  };

  const saveProfile = () => {
    void profileState.saveProfile({ name: draftName, bio: draftBio }).then((ok) => {
      if (ok) {
        setEditing(false);
      }
    });
  };

  return (
    <ProfileContext
      value={{
        state: {
          user,
          profile,
          posts: profileState.posts,
          activeTab,
          editing,
          draftName,
          draftBio,
          isSaving: profileState.isSaving,
          saveMessage: profileState.saveMessage,
        },
        actions: {
          setActiveTab,
          startEditing,
          cancelEditing: () => setEditing(false),
          setDraftName,
          setDraftBio,
          saveProfile,
          openPost: navigation.openPost,
          prefetchPost: navigation.prefetchPost,
          signOut: authActions.signOut,
        },
        meta: {},
      }}
    >
      {children}
    </ProfileContext>
  );
}

function HeroEditForm() {
  const { state, actions } = useProfileContext();
  const { theme } = useUnistyles();

  return (
    <View style={styles.editForm}>
      <TextInput
        value={state.draftName}
        onChangeText={actions.setDraftName}
        placeholder="表示名"
        placeholderTextColor={theme.colors.muted}
        style={styles.input}
      />
      <TextInput
        value={state.draftBio}
        onChangeText={actions.setDraftBio}
        placeholder="自己紹介"
        placeholderTextColor={theme.colors.muted}
        multiline
        style={[styles.input, styles.bioInput]}
      />
      {state.saveMessage ? (
        <Text selectable style={styles.errorText}>
          {state.saveMessage}
        </Text>
      ) : null}
      <GlassButtonGroup>
        <GlassGroupProminentButton
          label="保存"
          disabled={state.isSaving}
          onPress={actions.saveProfile}
        />
        <GlassGroupCancelButton label="キャンセル" onPress={actions.cancelEditing} />
      </GlassButtonGroup>
    </View>
  );
}

function HeroSummary() {
  const { state, actions } = useProfileContext();

  return (
    <>
      <View style={styles.heroTop}>
        <View style={styles.heroText}>
          <Text style={styles.displayName}>{state.profile?.name ?? state.user.name}</Text>
          <Text style={styles.publicId}>@{state.user.publicId}</Text>
        </View>
        <GlassActionButton
          label="編集"
          systemImage="pencil"
          size="small"
          onPress={actions.startEditing}
        />
      </View>
      {state.profile?.bio ? (
        <Text selectable style={styles.bio}>
          {state.profile.bio}
        </Text>
      ) : null}
    </>
  );
}

function HeroCard() {
  const { editing } = useProfileContext().state;
  return (
    <GlassSurface.Regular style={styles.heroCard}>
      {editing ? <HeroEditForm /> : <HeroSummary />}
    </GlassSurface.Regular>
  );
}

/**
 * Apple Music との連携（web の AppleMusicConnection と同じ）。連携すると、感想を書くときと結果のカードの再生ボタンで、
 * 試聴ではなく曲を初めからフル再生する。MusicKit を使えない端末（Android）では出さない。
 */
function AppleMusicCard() {
  const { state, actions } = usePreviewAudio();
  const { available, linked, linking, message } = state.appleMusic;
  if (!available) {
    return null;
  }

  return (
    <GlassSurface.Regular style={styles.serviceCard}>
      <View style={styles.heroTop}>
        <Text style={styles.sectionTitle}>Apple Music</Text>
        {linked ? <Text style={styles.linkedBadge}>連携中</Text> : null}
      </View>
      <Text style={styles.mutedText}>
        {linked
          ? "感想を書くときと結果のカードの再生ボタンで、曲を初めからフル再生します。"
          : "有料プランのアカウントを連携すると、試聴の代わりに曲を初めからフル再生できます。"}
      </Text>
      <View style={styles.serviceActions}>
        {linked ? (
          <GlassActionButton
            label="連携を解除"
            systemImage="xmark.circle"
            onPress={actions.unlinkAppleMusic}
          />
        ) : (
          <GlassProminentButton
            label={linking ? "連携中…" : "連携する"}
            systemImage="music.note"
            disabled={linking}
            onPress={actions.linkAppleMusic}
          />
        )}
      </View>
      {message ? (
        <Text selectable style={styles.mutedText}>
          {message}
        </Text>
      ) : null}
    </GlassSurface.Regular>
  );
}

function TabBar() {
  const { state, actions } = useProfileContext();
  return (
    <GlassSegmentedControl
      options={PROFILE_TABS}
      value={state.activeTab}
      onChange={actions.setActiveTab}
    />
  );
}

function PostsTab() {
  const { state, actions } = useProfileContext();

  return (
    <View style={styles.listGap}>
      {state.posts.length === 0 ? (
        <Text style={styles.mutedText}>まだ投稿がありません</Text>
      ) : (
        state.posts.map((post) => (
          <PostCard.Root
            key={post.id}
            post={post}
            onPress={() => actions.openPost(post.id)}
            onPressIn={() => actions.prefetchPost(post.id)}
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

function FavoriteSongsTab() {
  const songs = useProfileContext().state.profile?.favoriteSongs ?? [];

  return (
    <View style={styles.listGap}>
      {songs.length === 0 ? (
        <Text style={styles.mutedText}>お気に入りの曲はまだ登録されていません</Text>
      ) : (
        songs.map((item) => (
          <GlassSurface.Regular key={item.song.appleSongId} style={styles.favoriteCard}>
            <SongArtwork.Card uri={item.song.artworkUrl} />
            <View style={styles.heroText}>
              <Text numberOfLines={1} style={styles.favoriteTitle}>
                {item.emoji ? `${item.emoji} ` : ""}
                {item.song.title ?? "（曲名なし）"}
              </Text>
              <Text numberOfLines={1} style={styles.mutedText}>
                {item.song.artistName ?? ""}
              </Text>
              {item.comment ? <Text style={styles.bio}>{item.comment}</Text> : null}
            </View>
          </GlassSurface.Regular>
        ))
      )}
    </View>
  );
}

function FavoriteArtistsTab() {
  const artists = useProfileContext().state.profile?.favoriteArtists ?? [];

  return (
    <View style={styles.listGap}>
      {artists.length === 0 ? (
        <Text style={styles.mutedText}>お気に入りのアーティストはまだ登録されていません</Text>
      ) : (
        artists.map((item) => (
          <GlassSurface.Regular key={item.artist.id} style={styles.favoriteCard}>
            <SongArtwork.Card uri={item.artist.artworkUrl} />
            <View style={styles.heroText}>
              <Text numberOfLines={1} style={styles.favoriteTitle}>
                {item.emoji ? `${item.emoji} ` : ""}
                {item.artist.name}
              </Text>
              {item.comment ? <Text style={styles.bio}>{item.comment}</Text> : null}
            </View>
          </GlassSurface.Regular>
        ))
      )}
    </View>
  );
}

function ActiveTabContent() {
  const { activeTab } = useProfileContext().state;
  if (activeTab === "posts") {
    return <PostsTab />;
  }
  if (activeTab === "songs") {
    return <FavoriteSongsTab />;
  }
  return <FavoriteArtistsTab />;
}

function SignOutButton() {
  const { signOut } = useProfileContext().actions;
  return (
    <View style={styles.signOutWrap}>
      <GlassDestructiveButton
        label="ログアウト"
        systemImage="rectangle.portrait.and.arrow.right"
        onPress={signOut}
      />
    </View>
  );
}

const Profile = defineCompound({
  Provider: ProfileProvider,
  HeroCard,
  AppleMusicCard,
  TabBar,
  ActiveTabContent,
  SignOutButton,
});

export function ProfileScreen() {
  const { user } = useSignedInUser().state;

  return (
    <Profile.Provider user={user}>
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Profile.HeroCard />
        <Profile.AppleMusicCard />
        <Profile.TabBar />
        <Profile.ActiveTabContent />
        <Profile.SignOutButton />
      </ScrollView>
    </Profile.Provider>
  );
}

const styles = StyleSheet.create((theme, rt) => ({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  content: {
    paddingHorizontal: theme.space.px16,
    gap: theme.gap.section,
    paddingTop: rt.insets.top + 16,
    paddingBottom: rt.insets.bottom + 100,
  },
  // カードの角丸は投稿のカード（post-card）と同じ corner.card に揃える。
  heroCard: {
    borderRadius: theme.corner.card,
    borderCurve: "continuous",
    padding: theme.inset.hero,
    gap: theme.gap.stack,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.gap.inline,
  },
  heroText: {
    flex: 1,
    gap: theme.space.px2,
  },
  displayName: {
    color: theme.colors.text,
    ...theme.typography.text.title3,
    fontWeight: "700",
  },
  publicId: {
    color: theme.colors.muted,
    ...theme.typography.text.caption1,
  },
  bio: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
  },
  editForm: {
    gap: theme.gap.inline,
  },
  input: {
    backgroundColor: theme.colors.bg,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.corner.control,
    borderCurve: "continuous",
    paddingHorizontal: theme.space.px12,
    paddingVertical: theme.space.px8,
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
  },
  bioInput: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  serviceCard: {
    borderRadius: theme.corner.card,
    borderCurve: "continuous",
    padding: theme.inset.card,
    gap: theme.gap.stack,
  },
  serviceActions: {
    gap: theme.gap.stack,
    alignItems: "flex-start",
  },
  sectionTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "700",
  },
  linkedBadge: {
    color: theme.colors.primaryFg,
    backgroundColor: theme.colors.primary,
    ...theme.typography.text.caption2,
    fontWeight: "600",
    paddingHorizontal: theme.space.px8,
    paddingVertical: theme.space.px2,
    borderRadius: theme.corner.full,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  listGap: {
    gap: theme.gap.stack,
  },
  // ジャケット写真（corner.art）を inset.snug で囲む行なので、角丸は corner.row にする。
  favoriteCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.gap.inline,
    borderRadius: theme.corner.row,
    borderCurve: "continuous",
    padding: theme.inset.snug,
  },
  favoriteTitle: {
    color: theme.colors.text,
    ...theme.typography.text.subheadline,
    fontWeight: "600",
  },
  signOutWrap: {
    alignItems: "center",
    paddingTop: theme.space.px8,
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
