import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import { defineCompound } from "compound";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { motion } from "#/motion.stylex";
import { AppShell } from "#/shell/AppShell";
import { formatDateTime, initials, SongRow } from "./PostDetailScreen";
import { useSharedPostScreen } from "./SharedPostContext";
import { SharedPostProvider } from "./SharedPostProvider";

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
    gap: 8,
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
    gap: 24,
    width: "min(100%, 720px)",
    paddingInline: {
      default: 20,
      [chatMedia.compact]: 14,
    },
    paddingTop: {
      default: 28,
      [chatMedia.compact]: 16,
    },
    paddingBottom: "max(48px, env(safe-area-inset-bottom, 0px))",
    marginBlock: 0,
    marginInline: "auto",
  },
  postCard: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
    padding: 18,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 18,
  },
  postContent: {
    margin: 0,
    fontSize: 16,
    lineHeight: 1.7,
    color: t.text,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  postFooter: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  author: {
    display: "flex",
    gap: 8,
    alignItems: "center",
    minWidth: 0,
    fontSize: 13,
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
    fontSize: 11,
    borderRadius: 9999,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  timestamp: {
    flexShrink: 0,
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
    color: t.muted,
  },
  teaser: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    alignItems: "center",
    paddingBlock: 24,
    paddingInline: 18,
    textAlign: "center",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 14,
  },
  teaserTitle: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
    textWrap: "balance",
  },
  teaserDesc: {
    margin: 0,
    marginBottom: 6,
    fontSize: 13,
    lineHeight: 1.6,
    color: t.muted,
    textWrap: "pretty",
  },
  primaryBtn: {
    height: 38,
    paddingBlock: 0,
    paddingInline: 18,
    fontSize: 14,
    fontWeight: 600,
    color: t.bg,
    cursor: "pointer",
    backgroundColor: t.text,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 9999,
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
    gap: 12,
    alignItems: "center",
    paddingBlock: 48,
    paddingInline: 16,
    fontSize: 14,
    color: t.muted,
    textAlign: "center",
  },
  centerText: {
    margin: 0,
    fontSize: 15,
    color: t.text,
  },
  errorText: {
    margin: 0,
    color: t.danger,
  },
  textLink: {
    fontSize: 13,
    color: t.muted,
  },
});
