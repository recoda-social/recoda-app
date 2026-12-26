import { create, props as stylexProps } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import type { Me } from "#/lib/auth";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { TopbarProfileSwitch } from "#/profile-switch/ProfileSwitch";
import { AppShell } from "#/shell/AppShell";
import { MiniPlayerBar } from "#/songs/MiniPlayerBar";
import { useRootBackground } from "#/lib/use-root-background";
import { usePreviewPlayer } from "#/songs/preview-player";
import { AppleMusicConnection } from "./AppleMusicConnection";
import { FavoriteArtistsPanel } from "./FavoriteArtistsPanel";
import { FavoriteSongsPanel } from "./FavoriteSongsPanel";
import { ArrowLeftIcon } from "./icons";
import { useProfile } from "./ProfileContext";
import { ProfileHero } from "./ProfileHero";
import { ProfilePostsPanel } from "./ProfilePostsPanel";
import { ProfileProvider } from "./ProfileProvider";
import { AppToasts } from "#/shell/AppToasts";
import { textLeading, textSize } from "#/design/typography.stylex";

function ProfileTab({ value, children }: { value: string; children: ReactNode }) {
  return (
    <TabsTab
      value={value}
      render={(props, tabState) => (
        <button
          type="button"
          {...props}
          {...stylexProps(styles.tab, tabState.selected && styles.tabSelected)}
        />
      )}
    >
      {children}
    </TabsTab>
  );
}

function ProfileWorkspaceContent() {
  const { state } = useProfile();

  return (
    <div {...stylexProps(styles.shell)}>
      <div {...stylexProps(styles.stickyHeader)}>
        <AppShell.Topbar>
          <div {...stylexProps(styles.leftNav)}>
            <Button render={<Link to="/" />} {...stylexProps(styles.backBtn)}>
              <ArrowLeftIcon />
              <span>ホーム</span>
            </Button>
            <Link to="/" {...stylexProps(styles.brand)}>
              <AppShell.BrandIcon />
              <AppShell.BrandName style={styles.brandName} />
            </Link>
          </div>

          <div {...stylexProps(styles.rightNav)}>
            <TopbarProfileSwitch />
            <AppShell.SignOutButton />
          </div>
        </AppShell.Topbar>

        <MiniPlayerBar />
      </div>

      <main {...stylexProps(styles.main)}>
        <div {...stylexProps(styles.inner)}>
          {state.profileError ? (
            <p role="alert" {...stylexProps(styles.errorBanner)}>
              {state.profileError}
            </p>
          ) : null}

          <ProfileHero />
          <AppleMusicConnection />

          <Tabs defaultValue="posts" {...stylexProps(styles.tabs)}>
            <TabsList aria-label="プロフィールセクション" {...stylexProps(styles.tabsList)}>
              <ProfileTab value="posts">投稿</ProfileTab>
              <ProfileTab value="songs">好きな曲</ProfileTab>
              <ProfileTab value="artists">好きなアーティスト</ProfileTab>
              <TabsIndicator {...stylexProps(styles.tabIndicator)} />
            </TabsList>

            <TabsPanel value="posts" {...stylexProps(styles.tabPanel)}>
              <ProfilePostsPanel />
            </TabsPanel>
            <TabsPanel value="songs" {...stylexProps(styles.tabPanel)}>
              <FavoriteSongsPanel />
            </TabsPanel>
            <TabsPanel value="artists" {...stylexProps(styles.tabPanel)}>
              <FavoriteArtistsPanel />
            </TabsPanel>
          </Tabs>
        </div>
      </main>

      <AppToasts.Viewport side="bottom" align="end" />
    </div>
  );
}

export function ProfileScreen({ user }: { user: Me }) {
  const { preloadAppleMusic } = usePreviewPlayer().actions;
  useRootBackground();

  useEffect(() => {
    preloadAppleMusic();
  }, [preloadAppleMusic]);

  return (
    <ProfileProvider user={user}>
      <ProfileWorkspaceContent />
    </ProfileProvider>
  );
}

const styles = create({
  shell: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100dvh",
    color: t.text,
    colorScheme: "light dark",
    backgroundColor: t.bg,
  },
  stickyHeader: {
    position: "sticky",
    top: 0,
    zIndex: 10,
  },
  leftNav: {
    display: "flex",
    gap: gap.stack,
    alignItems: "center",
  },
  rightNav: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
  },
  backBtn: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: {
      default: 30,
      [chatMedia.compact]: 28,
    },
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    textDecoration: "none",
    cursor: "pointer",
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.controlSmall,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  brand: {
    display: "inline-flex",
    gap: gap.inline,
    alignItems: "center",
    color: t.text,
    textDecoration: "none",
  },
  brandName: {
    display: {
      default: "inline",
      [chatMedia.compact]: "none",
    },
  },
  main: {
    flex: "1",
    width: "100%",
  },
  inner: {
    display: "flex",
    flexDirection: "column",
    gap: gap.section,
    width: "min(100%, 760px)",
    // 画面の端の余白。上は見出しの枠（inset.hero）、左右はほかの画面と同じ inset.page にする。
    paddingTop: inset.hero,
    paddingRight: `max(${inset.page}, env(safe-area-inset-right, 0px))`,
    paddingBottom: {
      default: "max(48px, env(safe-area-inset-bottom, 0px))",
      [chatMedia.compact]: "max(32px, env(safe-area-inset-bottom, 0px))",
    },
    paddingLeft: `max(${inset.page}, env(safe-area-inset-left, 0px))`,
    marginBlock: 0,
    marginInline: "auto",
  },
  errorBanner: {
    padding: inset.compact,
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.danger,
    backgroundColor: t.surface,
    borderColor: t.danger,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
  tabs: {
    display: "flex",
    flexDirection: "column",
    gap: gap.group,
  },
  tabsList: {
    position: "relative",
    display: "flex",
    gap: gap.tight,
    paddingBottom: space.px2,
    borderBottomColor: t.border,
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
  },
  tab: {
    position: "relative",
    height: 38,
    paddingBlock: 0,
    // 高さ 38px なので左右は 16。幅 540px 以下では 3 つのタブを 1 行に収めるため 12 に詰める。
    paddingInline: {
      default: space.px16,
      [chatMedia.compact]: space.px12,
    },
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: {
      default: t.muted,
      ":hover": {
        default: t.muted,
        [chatMedia.hover]: t.text,
      },
    },
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transition: "color 150ms ease",
  },
  tabSelected: {
    fontWeight: 600,
    color: t.text,
  },
  tabIndicator: {
    position: "absolute",
    right: 0,
    bottom: -1,
    left: 0,
    height: 2,
    pointerEvents: "none",
    backgroundColor: t.primary,
    clipPath:
      "inset(0 calc(100% - var(--active-tab-left) - var(--active-tab-width)) 0 var(--active-tab-left) round 9999px)",
    transitionTimingFunction: motion.easeOut,
    transitionDuration: {
      default: "200ms",
      [chatMedia.reducedMotion]: "0ms",
    },
    transitionProperty: "clip-path",
  },
  tabPanel: {
    outline: "none",
  },
});
