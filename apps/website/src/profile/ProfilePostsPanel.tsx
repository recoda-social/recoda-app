import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@ui-sdk/react/alert-dialog";
import { Button } from "@ui-sdk/react/button";
import { Toggle } from "@ui-sdk/react/toggle";
import { LockIcon, MusicNoteIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { artworkUrl } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { ShareButton } from "#/posts/ShareButton";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { HeartFilledIcon, HeartIcon, TrashIcon } from "./icons";
import { useProfile } from "./ProfileContext";
import { orThrow } from "#/lib/query";
import { textLeading, textSize } from "#/design/typography.stylex";

const dateFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return dateFormatter.format(date);
}

function PostCard({ post, catalogSong }: { post: PostView; catalogSong?: AppleSong }) {
  const { state, actions } = useProfile();
  const songTitle = post.song?.title ?? "（曲名なし）";
  const isDeleting = state.deletingPostId === post.id;
  const isLiking = state.likingPostId === post.id;

  return (
    <article {...props(styles.card)}>
      {post.song ? (
        <div {...props(styles.songRow)}>
          <div {...props(styles.artWrap)}>
            {post.song.artworkUrl ? (
              <img
                src={artworkUrl(post.song.artworkUrl, 96)}
                alt=""
                width={44}
                height={44}
                {...props(styles.art)}
              />
            ) : (
              <div {...props(styles.art, styles.artFallback)} aria-hidden="true">
                <MusicNoteIcon />
              </div>
            )}
          </div>
          <div {...props(styles.songMeta)}>
            <span {...props(styles.songTitle)}>{songTitle}</span>
            {post.song.artistName ? (
              <span {...props(styles.songArtist)}>{post.song.artistName}</span>
            ) : null}
          </div>
          {catalogSong ? (
            <PreviewToggle song={catalogSong} title={songTitle} style={styles.iconBtn} />
          ) : null}
        </div>
      ) : null}

      <p {...props(styles.content)}>{post.content}</p>

      <footer {...props(styles.footer)}>
        <div {...props(styles.meta)}>
          <time dateTime={post.createdAt} {...props(styles.date)}>
            {formatDate(post.createdAt)}
          </time>
          {/* 公開がふつうなので、非公開の投稿にだけ印を付ける */}
          {post.visibility === "private" ? (
            <span {...props(styles.privateMark)}>
              <LockIcon size={13} />
              非公開
            </span>
          ) : null}
        </div>

        <div {...props(styles.actions)}>
          <Toggle
            pressed={post.likedByMe}
            disabled={isLiking}
            aria-label={`${songTitle} の投稿にいいね`}
            onPressedChange={(next) => {
              void actions.toggleLike(post.id, next);
            }}
            {...props(styles.likeToggle, post.likedByMe && styles.likeTogglePressed)}
          >
            {post.likedByMe ? <HeartFilledIcon /> : <HeartIcon />}
            <span {...props(styles.likeCount)}>{post.likeCount}</span>
          </Toggle>

          <ShareButton.Icon post={post} />

          <AlertDialog pendingAnnouncement="投稿を削除しています">
            <AlertDialogTrigger
              disabled={isDeleting}
              aria-label={`「${songTitle}」の投稿を削除`}
              {...props(styles.deleteBtn)}
            >
              <TrashIcon />
            </AlertDialogTrigger>
            <AlertDialogBackdrop {...props(styles.backdrop)} />
            <AlertDialogContent {...props(styles.dialog)}>
              <div {...props(styles.dialogHeading)}>
                <AlertDialogTitle {...props(styles.dialogTitle)}>
                  この投稿を削除しますか？
                </AlertDialogTitle>
                <AlertDialogDescription {...props(styles.dialogDesc)}>
                  「{songTitle}」への感想を削除します。削除した投稿は元に戻せません。
                </AlertDialogDescription>
              </div>
              <div {...props(styles.dialogFooter)}>
                <AlertDialogClose {...props(styles.secondaryBtn)}>キャンセル</AlertDialogClose>
                <AlertDialogClose
                  value="confirm"
                  data-agent-confirm={`「${songTitle}」の投稿を削除します`}
                  action={() => orThrow(actions.deletePost(post.id))}
                  {...props(styles.dangerBtn)}
                >
                  完全に削除
                </AlertDialogClose>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </footer>
    </article>
  );
}

export function ProfilePostsPanel() {
  const { state, actions } = useProfile();

  if (state.isPostsPending) {
    return (
      <div {...props(styles.stateBox)} aria-busy="true">
        投稿を読み込んでいます…
      </div>
    );
  }

  if (state.postsError) {
    return (
      <div role="alert" {...props(styles.errorBox)}>
        {state.postsError}
      </div>
    );
  }

  if (state.posts.length === 0) {
    return (
      <div {...props(styles.emptyBox)}>
        <div {...props(styles.emptyIcon)} aria-hidden="true">
          <MusicNoteIcon />
        </div>
        <h2 {...props(styles.emptyTitle)}>まだ投稿がありません</h2>
        <p {...props(styles.emptyDesc)}>
          気に入った曲の感想を書くと、ここに自分の記録が溜まっていきます。
        </p>
        <Button render={<Link to="/" />} {...props(styles.emptyCta)}>
          最初の感想を投稿する
        </Button>
      </div>
    );
  }

  return (
    <div {...props(styles.list)}>
      {state.posts.map((post) => {
        const catalogSong = post.song
          ? (state.catalogSongs.byId.get(post.song.appleSongId) ??
            state.catalogSongs.byIsrc.get(post.song.isrc.toUpperCase()))
          : undefined;
        return <PostCard key={post.id} post={post} catalogSong={catalogSong} />;
      })}

      {state.hasNextPosts ? (
        <div {...props(styles.moreWrap)}>
          <Button
            type="button"
            disabled={state.isFetchingNextPosts}
            onClick={actions.fetchMorePosts}
            {...props(styles.moreBtn)}
          >
            {state.isFetchingNextPosts ? "読み込み中…" : "さらに表示"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const styles = create({
  list: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    padding: inset.card,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  // 44px のジャケット（corner.art）を inset.snug で囲むので、角丸は corner.row にする。
  songRow: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    padding: inset.snug,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.row,
    cornerShape: "squircle",
  },
  artWrap: {
    flexShrink: 0,
    width: 44,
    height: 44,
    overflow: "hidden",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  art: {
    display: "block",
    width: 44,
    height: 44,
    objectFit: "cover",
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
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: t.text,
    whiteSpace: "nowrap",
  },
  songArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  iconBtn: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: 30,
    height: 30,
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
        [chatMedia.hover]: t.hover,
      },
    },
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.full,
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease, color 150ms ease`,
      [chatMedia.reducedMotion]: "background-color 120ms ease, color 120ms ease",
    },
  },
  content: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.text,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  footer: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
    // 区切り線の上（card の gap.stack）と下を同じ間隔にする。
    paddingTop: gap.stack,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  meta: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    minWidth: 0,
  },
  privateMark: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: 22,
    paddingBlock: 0,
    paddingInline: space.px8,
    fontSize: textSize.caption2,
    fontWeight: 600,
    lineHeight: textLeading.caption2,
    color: t.text,
    whiteSpace: "nowrap",
    backgroundColor: t.hover,
    borderRadius: corner.full,
  },
  date: {
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  actions: {
    display: "flex",
    gap: gap.tight,
    alignItems: "center",
  },
  likeToggle: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: 28,
    paddingBlock: 0,
    paddingInline: space.px8,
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
    borderRadius: corner.full,
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease, color 150ms ease, border-color 150ms ease`,
      [chatMedia.reducedMotion]:
        "background-color 120ms ease, color 120ms ease, border-color 120ms ease",
    },
  },
  likeTogglePressed: {
    color: t.danger,
    borderColor: t.danger,
  },
  likeCount: {
    fontVariantNumeric: "tabular-nums",
  },
  deleteBtn: {
    display: "grid",
    placeItems: "center",
    width: 28,
    height: 28,
    padding: 0,
    color: {
      default: t.muted,
      ":hover": {
        default: t.muted,
        [chatMedia.hover]: t.danger,
      },
    },
    cursor: "pointer",
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
    },
    borderStyle: "none",
    borderWidth: 0,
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease, color 150ms ease`,
      [chatMedia.reducedMotion]: "background-color 120ms ease, color 120ms ease",
    },
  },
  backdrop: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(0, 0, 0, 0.42)",
    opacity: {
      "@starting-style": 0,
      default: 1,
    },
    backdropFilter: "blur(2px)",
    transition: {
      default: `opacity 200ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 150ms ease",
    },
  },
  dialog: {
    display: "flex",
    flexDirection: "column",
    gap: gap.group,
    width: "min(420px, calc(100vw - 24px))",
    padding: inset.dialog,
    color: t.text,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.dialog,
    cornerShape: "squircle",
    boxShadow: t.shadow,
    opacity: {
      "@starting-style": 0,
      default: 1,
    },
    transform: {
      "@starting-style": {
        default: "scale(0.96)",
        [chatMedia.reducedMotion]: "none",
      },
      default: "scale(1)",
    },
    transformOrigin: "center",
    transition: {
      default: `opacity 200ms ${motion.easeOut}, transform 200ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 150ms ease",
    },
  },
  dialogHeading: {
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
  },
  dialogTitle: {
    margin: 0,
    fontSize: textSize.headline,
    fontWeight: 600,
    lineHeight: textLeading.headline,
  },
  dialogDesc: {
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
  dialogFooter: {
    display: "flex",
    gap: gap.inline,
    justifyContent: "flex-end",
  },
  secondaryBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    cursor: "pointer",
    backgroundColor: "transparent",
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  dangerBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: "#ffffff",
    cursor: "pointer",
    backgroundColor: t.danger,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  stateBox: {
    paddingBlock: space.px40,
    paddingInline: space.px16,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
    textAlign: "center",
  },
  errorBox: {
    padding: inset.compact,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.danger,
    backgroundColor: t.surface,
    borderColor: t.danger,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
  emptyBox: {
    display: "flex",
    flexDirection: "column",
    gap: gap.inline,
    alignItems: "center",
    // 中身が少ない空の状態なので、カードの inset より広く取る。
    padding: space.px32,
    textAlign: "center",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  emptyIcon: {
    display: "grid",
    placeItems: "center",
    width: 40,
    height: 40,
    color: t.muted,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  emptyTitle: {
    margin: 0,
    fontSize: textSize.callout,
    fontWeight: 600,
    lineHeight: textLeading.callout,
  },
  emptyDesc: {
    maxWidth: 360,
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
  emptyCta: {
    display: "inline-flex",
    alignItems: "center",
    height: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    // 説明の文とボタンを別のまとまりに見せるため、gap.inline に足して 16 空ける。
    marginTop: space.px8,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.primaryFg,
    textDecoration: "none",
    backgroundColor: t.primary,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  moreWrap: {
    display: "flex",
    justifyContent: "center",
    paddingTop: space.px4,
  },
  moreBtn: {
    height: 36,
    paddingBlock: 0,
    // 一覧の下に 1 つだけ置くボタンなので、押しやすいように左右を広く取る。
    paddingInline: space.px16,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    cursor: "pointer",
    backgroundColor: {
      default: t.surface,
      ":hover": {
        default: t.surface,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 150ms ${motion.easeOut}, background-color 140ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
});
