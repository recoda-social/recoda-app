import { create, props } from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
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
import { createCompoundContext, defineCompound, defineVariants } from "compound";
import type { CompoundContextValue } from "compound";
import type { ReactNode } from "react";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { ShareIcon } from "#/profile/icons";
import { useSharePost } from "./use-share-post";
import { textLeading, textSize } from "#/design/typography.stylex";

type ShareContextValue = CompoundContextValue<
  { post: PostView; isSharing: boolean },
  { share: () => void },
  { postId: string }
>;

const [ShareContext, useShare] = createCompoundContext<ShareContextValue>(
  "useShare は Share.Provider の中で使う",
);

/** 共有する投稿と、共有の操作を配る。共有の仕組みを知っているのは、この Provider だけである。 */
function Provider({ post, children }: { post: PostView; children: ReactNode }) {
  const { share, isSharing } = useSharePost();
  return (
    <ShareContext
      value={{
        state: { post, isSharing },
        actions: {
          share: () => {
            void share(post);
          },
        },
        meta: { postId: post.id },
      }}
    >
      {children}
    </ShareContext>
  );
}

/** 非公開の投稿を共有する前に、公開にしてよいかを確かめるダイアログ。 */
function ConfirmPublish() {
  const { actions } = useShare();
  return (
    <>
      <AlertDialogBackdrop {...props(styles.backdrop)} />
      <AlertDialogContent {...props(styles.dialog)}>
        <AlertDialogTitle {...props(styles.dialogTitle)}>公開にして共有しますか？</AlertDialogTitle>
        <AlertDialogDescription {...props(styles.dialogDesc)}>
          この投稿は非公開です。共有すると公開になり、リンクを知っている人は、ログインしなくてもこの投稿を読めます。
        </AlertDialogDescription>
        <div {...props(styles.dialogFooter)}>
          <AlertDialogClose {...props(styles.secondaryBtn)}>キャンセル</AlertDialogClose>
          {/* 共有シートはクリックの直後にしか開けないので、action の中で待たずに始める。 */}
          <AlertDialogClose value="confirm" action={actions.share} {...props(styles.primaryBtn)}>
            公開にして共有
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </>
  );
}

/** 共有のボタン。公開の投稿はすぐに共有し、非公開の投稿は ConfirmPublish で確かめてから共有する。 */
function Trigger({
  style,
  children,
  "aria-label": ariaLabel,
}: {
  style: StyleXStyles;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const { state, actions } = useShare();

  if (state.post.visibility === "public") {
    return (
      <Button
        type="button"
        disabled={state.isSharing}
        aria-label={ariaLabel}
        onClick={actions.share}
        {...props(style)}
      >
        {children}
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger disabled={state.isSharing} aria-label={ariaLabel} {...props(style)}>
        {children}
      </AlertDialogTrigger>
      <ConfirmPublish />
    </AlertDialog>
  );
}

const Share = defineCompound({ Provider, Trigger, ConfirmPublish });

/** 「共有」の文字が付いたボタン。投稿の詳細画面で使う。 */
function Labeled({ post }: { post: PostView }) {
  return (
    <Share.Provider post={post}>
      <Share.Trigger style={styles.shareBtn}>
        <ShareIcon />
        <span>共有</span>
      </Share.Trigger>
    </Share.Provider>
  );
}

/** アイコンだけのボタン。投稿一覧のカードで使う。 */
function Icon({ post }: { post: PostView }) {
  const label = post.song?.title ? `「${post.song.title}」の投稿を共有` : "投稿を共有";
  return (
    <Share.Provider post={post}>
      <Share.Trigger style={styles.shareIconBtn} aria-label={label}>
        <ShareIcon />
      </Share.Trigger>
    </Share.Provider>
  );
}

/** 自分の投稿の共有ボタン。置き場所に合わせて、変種を選ぶ。 */
export const ShareButton = defineVariants({ Labeled, Icon });

const styles = create({
  shareBtn: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: 30,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ease`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  shareIconBtn: {
    display: "grid",
    placeItems: "center",
    width: 28,
    height: 28,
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
    width: "min(420px, calc(100vw - 32px))",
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
  dialogTitle: {
    margin: 0,
    marginBottom: space.px8,
    fontSize: textSize.headline,
    fontWeight: 600,
    lineHeight: textLeading.headline,
  },
  dialogDesc: {
    margin: 0,
    marginBottom: gap.group,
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
  },
  primaryBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.bg,
    cursor: "pointer",
    backgroundColor: t.text,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
});
