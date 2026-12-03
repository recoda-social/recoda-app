import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { useEffect, useMemo } from "react";
import { MusicNoteIcon } from "#/chat/icons";
import { groupPostsByDate } from "#/chat/history-groups";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import type { Me } from "#/lib/auth";
import { artworkUrl, catalogSongsQuery } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { authorPostsInfiniteQuery } from "#/lib/profile";
import { motion } from "#/motion.stylex";
import { ArrowLeftIcon } from "#/profile/icons";
import { AppShell } from "#/shell/AppShell";
import { MiniPlayerBar } from "#/songs/MiniPlayerBar";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { useRootBackground } from "#/lib/use-root-background";
import { usePreviewPlayer } from "#/songs/preview-player";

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

function HistoryList({ publicId }: { publicId: string }) {
  const postsQuery = useInfiniteQuery(authorPostsInfiniteQuery(publicId));

  const posts = useMemo(
    () => postsQuery.data?.pages.flatMap((page) => page.posts) ?? [],
    [postsQuery.data],
  );
  const groups = useMemo(() => groupPostsByDate(posts), [posts]);

  const songIds = useMemo(
    () => posts.map((post) => post.song?.appleSongId).filter((id): id is string => Boolean(id)),
    [posts],
  );
  const catalogQuery = useQuery(catalogSongsQuery(songIds));

  const catalogSongs = useMemo(() => {
    const byId = new Map<string, AppleSong>();
    const byIsrc = new Map<string, AppleSong>();
    for (const song of catalogQuery.data ?? []) {
      byId.set(song.id, song);
      if (song.attributes.isrc) {
        byIsrc.set(song.attributes.isrc.toUpperCase(), song);
      }
    }
    return { byId, byIsrc };
  }, [catalogQuery.data]);

  if (postsQuery.isPending) {
    return (
      <div {...props(styles.stateText)} aria-busy="true">
        履歴を読み込んでいます…
      </div>
    );
  }

  if (postsQuery.isError) {
    return (
      <div role="alert" {...props(styles.errorText)}>
        {postsQuery.error.message}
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

      {postsQuery.hasNextPage ? (
        <div {...props(styles.moreWrap)}>
          <Button
            type="button"
            disabled={postsQuery.isFetchingNextPage}
            onClick={() => void postsQuery.fetchNextPage()}
            {...props(styles.moreBtn)}
          >
            {postsQuery.isFetchingNextPage ? "読み込み中…" : "さらに読み込む"}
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
          <HistoryList publicId={user.publicId} />
        </div>
      </main>
    </div>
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
    gap: 12,
    alignItems: "center",
  },
  backBtn: {
    display: "inline-flex",
    gap: 6,
    alignItems: "center",
    height: {
      default: 30,
      [chatMedia.compact]: 28,
    },
    paddingBlock: 0,
    paddingInline: 10,
    fontSize: 13,
    fontWeight: 500,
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
    borderRadius: 8,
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
    gap: 20,
    width: "min(100%, 720px)",
    paddingTop: 24,
    paddingRight: "max(16px, env(safe-area-inset-right, 0px))",
    paddingBottom: "max(48px, env(safe-area-inset-bottom, 0px))",
    paddingLeft: "max(16px, env(safe-area-inset-left, 0px))",
    marginBlock: 0,
    marginInline: "auto",
  },
  title: {
    margin: 0,
    fontSize: 20,
    fontWeight: 600,
    letterSpacing: "-0.01em",
  },
  groupList: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  group: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  dateHeading: {
    paddingBlock: 2,
    paddingInline: 8,
    margin: 0,
    fontSize: 11,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    color: t.muted,
  },
  items: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    padding: 0,
    margin: 0,
    listStyle: "none",
  },
  item: {
    display: "flex",
    gap: 4,
    alignItems: "center",
    paddingBlock: 2,
    paddingRight: 4,
    paddingLeft: 2,
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
    },
    borderRadius: 10,
    transition: `background-color 140ms ${motion.easeOut}`,
  },
  itemLink: {
    display: "flex",
    flex: "1",
    gap: 9,
    alignItems: "center",
    minWidth: 0,
    paddingBlock: 4,
    paddingInline: 6,
    color: "inherit",
    textDecoration: "none",
    borderRadius: 8,
  },
  art: {
    flexShrink: 0,
    width: 32,
    height: 32,
    objectFit: "cover",
    borderRadius: 6,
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
    gap: 1,
    minWidth: 0,
  },
  songTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 13,
    fontWeight: 500,
    lineHeight: 1.35,
    color: t.text,
    whiteSpace: "nowrap",
  },
  songArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 11.5,
    lineHeight: 1.3,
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
    borderRadius: 9999,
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
    paddingBlock: 24,
    paddingInline: 12,
    fontSize: 13,
    color: t.muted,
    textAlign: "center",
  },
  errorText: {
    paddingBlock: 12,
    paddingInline: 10,
    fontSize: 13,
    color: t.danger,
  },
  emptyBox: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
    paddingBlock: 24,
    paddingInline: 12,
  },
  emptyTitle: {
    margin: 0,
    fontSize: 13,
    fontWeight: 600,
    color: t.text,
  },
  emptyDesc: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.55,
    color: t.muted,
  },
  moreWrap: {
    display: "flex",
    justifyContent: "center",
    paddingTop: 4,
    paddingBottom: 4,
  },
  moreBtn: {
    width: "100%",
    height: 32,
    paddingBlock: 0,
    paddingInline: 12,
    fontSize: 12,
    fontWeight: 500,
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
    borderRadius: 8,
    transition: `background-color 140ms ${motion.easeOut}, color 140ms ${motion.easeOut}`,
  },
});
