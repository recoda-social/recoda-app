import { create, props } from "@stylexjs/stylex";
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
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import type { PostView } from "#/lib/posts";
import { motion } from "#/motion.stylex";
import { ShareIcon } from "#/profile/icons";
import { useSharePost } from "./use-share-post";

/**
 * 自分の投稿の共有ボタン。非公開の投稿は、公開にしてよいかを確かめてから共有する。
 * iconOnly のときは、投稿一覧のカードに合わせてアイコンだけを表示する。
 */
export function ShareControl({ post, iconOnly = false }: { post: PostView; iconOnly?: boolean }) {
  const { share, isSharing } = useSharePost();
  const songTitle = post.song?.title;
  const ariaLabel = iconOnly
    ? songTitle
      ? `「${songTitle}」の投稿を共有`
      : "投稿を共有"
    : undefined;
  const buttonStyle = iconOnly ? styles.shareIconBtn : styles.shareBtn;
  const label = iconOnly ? (
    <ShareIcon />
  ) : (
    <>
      <ShareIcon />
      <span>共有</span>
    </>
  );

  if (post.visibility === "public") {
    return (
      <Button
        type="button"
        disabled={isSharing}
        aria-label={ariaLabel}
        onClick={() => {
          void share(post);
        }}
        {...props(buttonStyle)}
      >
        {label}
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger disabled={isSharing} aria-label={ariaLabel} {...props(buttonStyle)}>
        {label}
      </AlertDialogTrigger>
      <AlertDialogBackdrop {...props(styles.backdrop)} />
      <AlertDialogContent {...props(styles.dialog)}>
        <AlertDialogTitle {...props(styles.dialogTitle)}>公開にして共有しますか？</AlertDialogTitle>
        <AlertDialogDescription {...props(styles.dialogDesc)}>
          この投稿は非公開です。共有すると公開になり、リンクを知っている人は、ログインしなくてもこの投稿を読めます。
        </AlertDialogDescription>
        <div {...props(styles.dialogFooter)}>
          <AlertDialogClose {...props(styles.secondaryBtn)}>キャンセル</AlertDialogClose>
          {/* 共有シートはクリックの直後にしか開けないので、action の中で待たずに始める。 */}
          <AlertDialogClose
            value="confirm"
            action={() => {
              void share(post);
            }}
            {...props(styles.primaryBtn)}
          >
            公開にして共有
          </AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const styles = create({
  shareBtn: {
    display: "inline-flex",
    gap: 6,
    alignItems: "center",
    height: 30,
    paddingBlock: 0,
    paddingInline: 12,
    fontSize: 13,
    fontWeight: 500,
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
    borderRadius: 9999,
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
    borderRadius: 8,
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
    width: "min(420px, calc(100vw - 24px))",
    padding: 20,
    color: t.text,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 18,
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
    marginBottom: 8,
    fontSize: 17,
    fontWeight: 600,
  },
  dialogDesc: {
    margin: 0,
    marginBottom: 18,
    fontSize: 14,
    lineHeight: 1.6,
    color: t.muted,
  },
  dialogFooter: {
    display: "flex",
    gap: 8,
    justifyContent: "flex-end",
  },
  secondaryBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: 14,
    fontSize: 13,
    fontWeight: 500,
    color: t.text,
    cursor: "pointer",
    backgroundColor: "transparent",
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 10,
  },
  primaryBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: 14,
    fontSize: 13,
    fontWeight: 600,
    color: t.bg,
    cursor: "pointer",
    backgroundColor: t.text,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 10,
  },
});
