import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { useEffect } from "react";
import { MusicNoteIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import type { Me } from "#/lib/auth";
import { artworkUrl } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { ArrowLeftIcon } from "#/profile/icons";
import { AppShell } from "#/shell/AppShell";
import { MiniPlayerBar } from "#/songs/MiniPlayerBar";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { useRootBackground } from "#/lib/use-root-background";
import { usePreviewPlayer } from "#/songs/preview-player";
import { useHistory } from "./HistoryContext";
import { HistoryProvider } from "./HistoryProvider";
import { textLeading, textSize } from "#/design/typography.stylex";

function HistorySongItem({ post, catalogSong }: { post: PostView; catalogSong?: AppleSong }) {
  const songTitle = post.song?.title ?? "（曲名なし）";
  const artistName = post.song?.artistName ?? "";

  return (
    <li {...props(styles.item)}>
      <Link to="/posts/$postId" params={{ postId: post.id }} {...props(styles.itemLink)}>
        {post.song?.artworkUrl ? (
          <img
            src={artworkUrl(post.song.artworkUrl, 96)}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            {...props(styles.art)}
          />
        ) : (
          <div {...props(styles.art, styles.artFallback)} aria-hidden="true">
            <MusicNoteIcon />
          </div>
        )}
        <div {...props(styles.songMeta)}>
          <span {...props(styles.songTitle)}>{songTitle}</span>
          {artistName ? <span {...props(styles.songArtist)}>{artistName}</span> : null}
        </div>
      </Link>
      {catalogSong ? (
        <PreviewToggle song={catalogSong} title={songTitle} style={styles.previewBtn} />
      ) : null}
    </li>
  );
}

function HistoryList() {
  const { state, actions } = useHistory();
  const { groups, catalogSongs, isPending, errorMessage, hasNextPage, isFetchingNextPage } = state;

  if (isPending) {
    return (
      <div {...props(styles.stateText)} aria-busy="true">
        履歴を読み込んでいます…
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div role="alert" {...props(styles.errorText)}>
        {errorMessage}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div {...props(styles.emptyBox)}>
        <p {...props(styles.emptyTitle)}>まだ投稿がありません</p>
        <p {...props(styles.emptyDesc)}>曲の感想を送ると、日付ごとにここに並びます。</p>
      </div>
    );
  }

  return (
    <div {...props(styles.groupList)}>
      {groups.map((group) => {
        const headingId = `history-date-${group.dateKey}`;
        return (
          <section key={group.dateKey} aria-labelledby={headingId} {...props(styles.group)}>
            <h2 id={headingId} {...props(styles.dateHeading)}>
              <time dateTime={group.dateKey}>{group.label}</time>
            </h2>
            <ul {...props(styles.items)}>
              {group.posts.map((post) => {
                const catalogSong = post.song
                  ? (catalogSongs.byId.get(post.song.appleSongId) ??
                    catalogSongs.byIsrc.get(post.song.isrc.toUpperCase()))
                  : undefined;
                return <HistorySongItem key={post.id} post={post} catalogSong={catalogSong} />;
              })}
            </ul>
          </section>
        );
      })}

      {hasNextPage ? (
        <div {...props(styles.moreWrap)}>
          <Button
            type="button"
            disabled={isFetchingNextPage}
            onClick={actions.loadMore}
            {...props(styles.moreBtn)}
          >
            {isFetchingNextPage ? "読み込み中…" : "さらに読み込む"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function HistoryScreen({ user }: { user: Me }) {
  const { preloadAppleMusic } = usePreviewPlayer().actions;
  useRootBackground();

  useEffect(() => {
    preloadAppleMusic();
  }, [preloadAppleMusic]);

  return (
    <HistoryProvider publicId={user.publicId}>
      <div {...props(styles.shell)}>
        <div {...props(styles.stickyHeader)}>
          <AppShell.Topbar>
            <div {...props(styles.leftNav)}>
              <Button render={<Link to="/profile" />} {...props(styles.backBtn)}>
                <ArrowLeftIcon />
                <span>アカウント</span>
              </Button>
            </div>
            <AppShell.SignOutButton />
          </AppShell.Topbar>
          <MiniPlayerBar />
        </div>

        <main {...props(styles.main)}>
          <div {...props(styles.inner)}>
            <h1 {...props(styles.title)}>投稿履歴</h1>
            <HistoryList />
          </div>
        </main>
      </div>
    </HistoryProvider>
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
  main: {
    flexGrow: 1,
    width: "100%",
  },
  inner: {
    display: "flex",
    flexDirection: "column",
    gap: gap.section,
    width: "min(100%, 720px)",
    paddingTop: gap.section,
    paddingRight: `max(${inset.page}, env(safe-area-inset-right, 0px))`,
    paddingBottom: "max(48px, env(safe-area-inset-bottom, 0px))",
    paddingLeft: `max(${inset.page}, env(safe-area-inset-left, 0px))`,
    marginBlock: 0,
    marginInline: "auto",
  },
  title: {
    margin: 0,
    fontSize: textSize.title3,
    fontWeight: 600,
    lineHeight: textLeading.title3,
    letterSpacing: "-0.01em",
  },
  groupList: {
    display: "flex",
    flexDirection: "column",
    gap: gap.group,
  },
  group: {
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
  },
  dateHeading: {
    paddingBlock: space.px2,
    paddingInline: space.px8,
    margin: 0,
    fontSize: textSize.caption2,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  items: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    padding: 0,
    margin: 0,
    listStyle: "none",
  },
  item: {
    display: "flex",
    gap: gap.tight,
    alignItems: "center",
    padding: inset.tight,
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
    },
    borderRadius: corner.row,
    cornerShape: "squircle",
    transition: `background-color 140ms ${motion.easeOut}`,
  },
  itemLink: {
    display: "flex",
    flex: "1",
    gap: gap.inline,
    alignItems: "center",
    minWidth: 0,
    padding: inset.tight,
    color: "inherit",
    textDecoration: "none",
    borderRadius: corner.attachment,
    cornerShape: "squircle",
  },
  art: {
    flexShrink: 0,
    width: 32,
    height: 32,
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  artFallback: {
    display: "grid",
    placeItems: "center",
    color: t.muted,
    backgroundColor: t.hover,
  },
  songMeta: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  songTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    whiteSpace: "nowrap",
  },
  songArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  previewBtn: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: 26,
    height: 26,
    padding: 0,
    color: {
      default: t.muted,
      ":hover": {
        default: t.muted,
        [chatMedia.hover]: t.text,
      },
    },
    cursor: "pointer",
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.surfaceElevated,
      },
    },
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.full,
    transform: {
      default: null,
      ":active": {
        default: "scale(0.95)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 150ms ${motion.easeOut}, background-color 140ms ${motion.easeOut}, color 140ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease, color 120ms ease",
    },
  },
  stateText: {
    paddingBlock: space.px24,
    paddingInline: space.px8,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
    textAlign: "center",
  },
  errorText: {
    paddingBlock: space.px12,
    paddingInline: space.px8,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.danger,
  },
  emptyBox: {
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
    paddingBlock: space.px24,
    paddingInline: space.px8,
  },
  emptyTitle: {
    margin: 0,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.text,
  },
  emptyDesc: {
    margin: 0,
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  moreWrap: {
    display: "flex",
    justifyContent: "center",
    paddingBlock: space.px4,
  },
  moreBtn: {
    width: "100%",
    height: 32,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
    color: t.muted,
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
    borderRadius: corner.control,
    cornerShape: "squircle",
    transition: `background-color 140ms ${motion.easeOut}, color 140ms ${motion.easeOut}`,
  },
});
