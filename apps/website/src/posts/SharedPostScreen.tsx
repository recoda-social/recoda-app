import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { defineCompound } from "compound";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { AppShell } from "#/shell/AppShell";
import { formatDateTime, initials, SongRow } from "./PostDetailScreen";
import { useSharedPostScreen } from "./SharedPostContext";
import { SharedPostProvider } from "./SharedPostProvider";
import { textLeading, textSize } from "#/design/typography.stylex";

/** ログインを促すボタン。ログインの後は、いま開いている投稿のページに戻る。 */
function SignInButton({ children }: { children: string }) {
  const { actions } = useSharedPostScreen();
  return (
    <Button type="button" onClick={actions.signIn} {...props(styles.primaryBtn)}>
      {children}
    </Button>
  );
}

/** 共有していない投稿のリンクを開いたとき。投稿の有無は明かさない（docs/adr/0028-share-gate-with-shared-at.md）。 */
function SignInRequired() {
  return (
    <div {...props(styles.centerBox)}>
      <p {...props(styles.centerText)}>投稿を表示するにはログインが必要です。</p>
      <SignInButton>ログインして見る</SignInButton>
      <Link to="/" {...props(styles.textLink)}>
        トップページへ戻る
      </Link>
    </div>
  );
}

function Loading() {
  return (
    <div {...props(styles.centerBox)} aria-busy="true">
      投稿を読み込んでいます…
    </div>
  );
}

function NetworkError({ message }: { message: string }) {
  return (
    <p role="alert" {...props(styles.centerBox, styles.errorText)}>
      {message}
    </p>
  );
}

function Card() {
  const { post } = useSharedPostScreen().state;
  if (!post) {
    return null;
  }
  return (
    <section aria-label={`${post.author.name}さんの感想`} {...props(styles.postCard)}>
      <SongRow post={post} />
      <p {...props(styles.postContent)}>{post.content}</p>
      <footer {...props(styles.postFooter)}>
        <div {...props(styles.author)}>
          <Avatar {...props(styles.avatar)}>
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
        <time dateTime={post.createdAt} {...props(styles.timestamp)}>
          {formatDateTime(post.createdAt)}
        </time>
      </footer>
    </section>
  );
}

/** 似た感想が見つかっているとき。本文は見せず、件数だけを出してログインを促す。 */
function SimilarCountTeaser({ count }: { count: number }) {
  return (
    <section aria-labelledby="shared-similar-heading" {...props(styles.teaser)}>
      <h2 id="shared-similar-heading" {...props(styles.teaserTitle)}>
        この感想に近い感想が {count} 件見つかっています
      </h2>
      <p {...props(styles.teaserDesc)}>
        ログインすると読めます。あなたも曲の感想を書いてみませんか。
      </p>
      <SignInButton>recoda で感想を書く</SignInButton>
    </section>
  );
}

/** 件数を出せないとき（閲覧期限を過ぎた、またはまだ探していない、または 0 件）。案内だけを出す。 */
function SimilarInvitation() {
  return (
    <section aria-labelledby="shared-similar-heading" {...props(styles.teaser)}>
      <h2 id="shared-similar-heading" {...props(styles.teaserTitle)}>
        recoda では、自分の感想に近い感想と出会えます
      </h2>
      <p {...props(styles.teaserDesc)}>
        曲を聴いて感じたことを書くと、近い感覚の人の感想が届きます。
      </p>
      <SignInButton>recoda で感想を書く</SignInButton>
    </section>
  );
}

function SimilarTeaser() {
  const { similarCount } = useSharedPostScreen().state;
  return similarCount !== null && similarCount > 0 ? (
    <SimilarCountTeaser count={similarCount} />
  ) : (
    <SimilarInvitation />
  );
}

/** 読み込みの状態に合わせて、本文を切り替える。 */
function Body() {
  const { state } = useSharedPostScreen();
  if (state.isPending) {
    return <Loading />;
  }
  if (state.networkError !== null) {
    return <NetworkError message={state.networkError} />;
  }
  if (state.isUnavailable) {
    return <SignInRequired />;
  }
  return (
    <>
      <Card />
      <SimilarTeaser />
    </>
  );
}

const SharedPost = defineCompound({ Provider: SharedPostProvider, Body, Card, SimilarTeaser });

/** ログインしていない人が、共有された投稿のリンクを開いたときの画面。 */
export function SharedPostScreen({ postId }: { postId: string }) {
  return (
    <SharedPost.Provider postId={postId}>
      <div {...props(styles.shell)}>
        <AppShell.Topbar>
          <Link to="/" {...props(styles.brand)}>
            <AppShell.BrandIcon />
            <AppShell.BrandName />
          </Link>
        </AppShell.Topbar>
        <main {...props(styles.main)}>
          <div {...props(styles.inner)}>
            <SharedPost.Body />
          </div>
        </main>
      </div>
    </SharedPost.Provider>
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
  brand: {
    display: "inline-flex",
    gap: gap.inline,
    alignItems: "center",
    color: "inherit",
    textDecoration: "none",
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
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: gap.stack,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  author: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    minWidth: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
  avatar: {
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
  timestamp: {
    flexShrink: 0,
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  teaser: {
    display: "flex",
    flexDirection: "column",
    gap: space.px8,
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
  teaserTitle: {
    margin: 0,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    textWrap: "balance",
  },
  teaserDesc: {
    margin: 0,
    marginBottom: space.px8,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
    textWrap: "pretty",
  },
  primaryBtn: {
    height: 38,
    paddingBlock: 0,
    paddingInline: space.px16,
    fontSize: textSize.subheadline,
    fontWeight: 600,
    lineHeight: textLeading.subheadline,
    color: t.bg,
    cursor: "pointer",
    backgroundColor: t.text,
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
      default: `transform 160ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  centerBox: {
    display: "flex",
    flexDirection: "column",
    gap: gap.stack,
    alignItems: "center",
    paddingBlock: space.px48,
    paddingInline: space.px16,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
    textAlign: "center",
  },
  centerText: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.text,
  },
  errorText: {
    margin: 0,
    color: t.danger,
  },
  textLink: {
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
});
