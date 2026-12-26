import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { useAuth } from "#/auth/AuthContext";
import { MusicNoteIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { BudouxText } from "#/landing/BudouxText";
import { artworkUrl } from "#/lib/musickit";
import type { AppleSong } from "#/lib/musickit";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { ArrowLeftIcon } from "#/profile/icons";
import { AppShell } from "#/shell/AppShell";
import { AppToasts } from "#/shell/AppToasts";
import { MiniPlayerBar } from "#/songs/MiniPlayerBar";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { usePostDetail } from "./PostDetailContext";
import { PostDetailProvider } from "./PostDetailProvider";
import { ShareButton } from "./ShareButton";
import { textLeading, textSize } from "#/design/typography.stylex";

const dateTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const expiresFormatter = new Intl.DateTimeFormat("ja-JP", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDateTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return dateTimeFormatter.format(date);
}

function formatExpiresAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return expiresFormatter.format(date);
}

export function initials(name: string) {
  return Array.from(name.trim()).slice(0, 2).join("") || "U";
}

export function SongRow({
  post,
  catalogSong,
  onPlay,
}: {
  post: PostView;
  catalogSong?: AppleSong;
  onPlay?: () => void;
}) {
  if (!post.song) {
    return null;
  }
  const title = post.song.title ?? "（曲名なし）";

  return (
    <div {...props(styles.songRow)}>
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
      <div {...props(styles.songMeta)}>
        <span {...props(styles.songTitle)}>{title}</span>
        {post.song.artistName ? (
          <span {...props(styles.songArtist)}>{post.song.artistName}</span>
        ) : null}
      </div>
      {catalogSong ? (
        <PreviewToggle song={catalogSong} title={title} style={styles.iconBtn} onPlay={onPlay} />
      ) : null}
    </div>
  );
}

function SimilarPostCard({ post, catalogSong }: { post: PostView; catalogSong?: AppleSong }) {
  const { actions } = usePostDetail();

  return (
    <article {...props(styles.similarCard)}>
      <SongRow
        post={post}
        catalogSong={catalogSong}
        onPlay={() =>
          post.song &&
          actions.recordPlayedSong({
            songId: post.song.appleSongId,
            isrc: post.song.isrc,
          })
        }
      />
      <p {...props(styles.similarQuote)}>
        <BudouxText text={post.content} />
      </p>
      <div {...props(styles.similarAuthor)}>
        <Avatar {...props(styles.avatarSm)}>
          {post.author.image ? (
            <AvatarImage
              src={post.author.image}
              alt={post.author.name}
              referrerPolicy="no-referrer"
              {...props(styles.avatarImg)}
            />
          ) : null}
          <AvatarFallback>
            <span aria-hidden="true">{initials(post.author.name)}</span>
            <span data-slot="visually-hidden">{post.author.name}</span>
          </AvatarFallback>
        </Avatar>
        <span>{post.author.name}</span>
      </div>
    </article>
  );
}

function PostDetailHeader() {
  return (
    <div {...props(styles.stickyHeader)}>
      <AppShell.Topbar>
        <div {...props(styles.leftNav)}>
          <Button render={<Link to="/" />} {...props(styles.backBtn)}>
            <ArrowLeftIcon />
            <span>ホーム</span>
          </Button>
          <Link to="/" {...props(styles.brand)}>
            <AppShell.BrandIcon />
            <AppShell.BrandName style={styles.brandName} />
          </Link>
        </div>

        <AppShell.SignOutButton />
      </AppShell.Topbar>

      <MiniPlayerBar />
    </div>
  );
}

/** 投稿主に出す共有ボタン。非公開の投稿では、公開にしてよいかを先に確かめる。 */
function PostArticleCard() {
  const { state, actions } = usePostDetail();
  const auth = useAuth();
  if (!state.post) {
    return null;
  }
  const isOwner = auth.state.user?.publicId === state.post.author.publicId;

  return (
    <section aria-label="あなたの投稿" {...props(styles.postCard)}>
      <SongRow post={state.post} catalogSong={actions.lookupCatalogSong(state.post)} />
      <p {...props(styles.postContent)}>{state.post.content}</p>
      <footer {...props(styles.postFooter, isOwner && styles.postFooterWithShare)}>
        {isOwner ? <ShareButton.Labeled post={state.post} /> : null}
        <time dateTime={state.post.createdAt} {...props(styles.timestamp)}>
          {formatDateTime(state.post.createdAt)}
        </time>
      </footer>
    </section>
  );
}

function SimilarPostsSection() {
  const { state, actions } = usePostDetail();
  const { similarPosts, isSimilarPending, similarError, similarExpired, similarExpiresAt } = state;

  return (
    <section aria-labelledby="similar-section-heading" {...props(styles.section)}>
      <div {...props(styles.sectionHeader)}>
        <div {...props(styles.sectionTitleGroup)}>
          <h2 id="similar-section-heading" {...props(styles.sectionTitle)}>
            近い感覚の曲
          </h2>
          {similarExpiresAt ? (
            <span {...props(styles.expiryHint)}>
              {formatExpiresAt(similarExpiresAt)} まで閲覧可能
            </span>
          ) : null}
        </div>
      </div>

      {isSimilarPending ? (
        <div {...props(styles.stateBox)} aria-busy="true">
          検索結果を読み込んでいます…
        </div>
      ) : similarError ? (
        <p role="alert" {...props(styles.inlineError)}>
          {similarError}
        </p>
      ) : similarExpired ? (
        <div {...props(styles.expiredCard)}>
          <p {...props(styles.expiredTitle)}>検索結果の閲覧期限（24時間）を過ぎました</p>
          <p {...props(styles.expiredDesc)}>
            投稿した感想は引き続きいつでもこのページから見返せます。
          </p>
        </div>
      ) : similarPosts.length > 0 ? (
        <div {...props(styles.similarList)}>
          {similarPosts.map((post) => (
            <SimilarPostCard
              key={post.id}
              post={post}
              catalogSong={actions.lookupCatalogSong(post)}
            />
          ))}
        </div>
      ) : (
        <div {...props(styles.expiredCard)}>
          <p {...props(styles.expiredDesc)}>まだ近い感覚の感想は見つかりませんでした。</p>
        </div>
      )}
    </section>
  );
}

function PostDetailBody() {
  const { state } = usePostDetail();

  return (
    <main {...props(styles.main)}>
      <div {...props(styles.inner)}>
        {state.isPostPending ? (
          <div {...props(styles.stateBox)} aria-busy="true">
            投稿を読み込んでいます…
          </div>
        ) : state.postError ? (
          <div role="alert" {...props(styles.errorBox)}>
            <p {...props(styles.errorMessage)}>{state.postError.message}</p>
            <Button render={<Link to="/" />} {...props(styles.errorAction)}>
              ホームに戻る
            </Button>
          </div>
        ) : (
          <>
            <PostArticleCard />
            <SimilarPostsSection />
          </>
        )}
      </div>
    </main>
  );
}

export function PostDetailScreen({ postId }: { postId: string }) {
  return (
    <AppToasts.Provider>
      <PostDetailProvider postId={postId}>
        <div {...props(styles.shell)}>
          <PostDetailHeader />
          <PostDetailBody />
        </div>
      </PostDetailProvider>
      <AppToasts.Viewport side="bottom" align="center" />
    </AppToasts.Provider>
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
    minWidth: 0,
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
    transition: "background-color 150ms ease",
  },
  brand: {
    display: "inline-flex",
    gap: gap.inline,
    alignItems: "center",
    color: "inherit",
    textDecoration: "none",
  },
  brandName: {
    display: {
      default: "inline",
      [chatMedia.compact]: "none",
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
  postCard: {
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
  postContent: {
    margin: 0,
    fontSize: textSize.callout,
    lineHeight: textLeading.callout,
    color: t.text,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  postFooter: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingTop: gap.stack,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  postFooterWithShare: {
    justifyContent: "space-between",
  },
  timestamp: {
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  // ジャケット写真から枠までの間隔を上下左右で揃え（inset.snug）、角丸はジャケットの角丸 + padding（corner.row）にする。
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
  art: {
    flexShrink: 0,
    width: 44,
    height: 44,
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}, color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease, color 120ms ease",
    },
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
  },
  sectionHeader: {
    display: "flex",
    flexWrap: "wrap",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitleGroup: {
    display: "flex",
    flexWrap: "wrap",
    gap: gap.inline,
    alignItems: "baseline",
  },
  sectionTitle: {
    margin: 0,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    letterSpacing: "-0.01em",
  },
  expiryHint: {
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  similarList: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
  },
  similarCard: {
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
  similarQuote: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  similarAuthor: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  avatarSm: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: 24,
    height: 24,
    overflow: "hidden",
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
    borderRadius: corner.full,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  expiredCard: {
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
    padding: inset.hero,
    textAlign: "center",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  expiredTitle: {
    margin: 0,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: t.text,
  },
  expiredDesc: {
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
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
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    alignItems: "center",
    padding: inset.hero,
    textAlign: "center",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  errorMessage: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.danger,
  },
  errorAction: {
    display: "inline-flex",
    alignItems: "center",
    height: 34,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    textDecoration: "none",
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.full,
  },
  inlineError: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.danger,
  },
});
