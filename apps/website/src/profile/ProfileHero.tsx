import { create, props } from "@stylexjs/stylex";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { CloseIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { EditIcon } from "./icons";
import { useProfile } from "./ProfileContext";
import { createCompoundContext } from "compound";
import { textLeading, textSize } from "#/design/typography.stylex";

function initials(name: string) {
  return Array.from(name.trim()).slice(0, 2).join("") || "U";
}

function countChars(value: string) {
  return Array.from(value.trim()).length;
}

type ProfileEditContextValue = {
  state: {
    open: boolean;
    name: string;
    bio: string;
    nameError: string | null;
    nameLength: number;
    bioLength: number;
    isUpdating: boolean;
    canSubmit: boolean;
  };
  actions: {
    onOpenChange: (next: boolean) => void;
    onOpenChangeComplete: (open: boolean) => void;
    updateName: (value: string) => void;
    updateBio: (value: string) => void;
    submit: (event: React.FormEvent<HTMLFormElement>) => void;
  };
  meta: {
    userNameMax: number;
    userBioMax: number;
  };
};

const [ProfileEditContext, useProfileEdit] = createCompoundContext<ProfileEditContextValue>(
  "useProfileEdit は ProfileEditProvider の中で使う",
);

function ProfileEditProvider({ children }: { children: ReactNode }) {
  const { state, actions, meta } = useProfile();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(state.user.name);
  const [bio, setBio] = useState(state.user.bio ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const savedScrollYRef = useRef<number | null>(null);

  const onOpenChange = (next: boolean) => {
    if (next) {
      savedScrollYRef.current = window.scrollY;
      setName(state.profile?.name ?? state.user.name);
      setBio(state.profile?.bio ?? state.user.bio ?? "");
      setNameError(null);
    } else if (savedScrollYRef.current !== null) {
      const targetY = savedScrollYRef.current;
      requestAnimationFrame(() => window.scrollTo(0, targetY));
    }
    setOpen(next);
  };

  const onOpenChangeComplete = (isOpen: boolean) => {
    if (!isOpen && savedScrollYRef.current !== null) {
      const targetY = savedScrollYRef.current;
      savedScrollYRef.current = null;
      window.scrollTo(0, targetY);
    }
  };

  const nameLength = countChars(name);
  const bioLength = countChars(bio);
  const canSubmit =
    !state.isUpdatingProfile && Boolean(name.trim()) && bioLength <= meta.userBioMax;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("表示名を入力してください");
      return;
    }
    if (nameLength > meta.userNameMax) {
      setNameError(`表示名は ${meta.userNameMax} 文字以内で入力してください`);
      return;
    }
    if (bioLength > meta.userBioMax) {
      return;
    }
    void actions.updateProfile({ name: trimmedName, bio: bio.trim() }).then((result) => {
      // 失敗の通知は Provider 側の toast で行う。ダイアログは開いたままにする。
      if (!(result instanceof Error)) {
        setOpen(false);
      }
    });
  };

  return (
    <ProfileEditContext
      value={{
        state: {
          open,
          name,
          bio,
          nameError,
          nameLength,
          bioLength,
          isUpdating: state.isUpdatingProfile,
          canSubmit,
        },
        actions: {
          onOpenChange,
          onOpenChangeComplete,
          updateName: (value) => {
            setName(value);
            setNameError(null);
          },
          updateBio: setBio,
          submit,
        },
        meta: {
          userNameMax: meta.userNameMax,
          userBioMax: meta.userBioMax,
        },
      }}
    >
      {children}
    </ProfileEditContext>
  );
}

function ProfileEditDialogContent() {
  const { state, actions, meta } = useProfileEdit();

  return (
    <Dialog
      open={state.open}
      onOpenChange={actions.onOpenChange}
      onOpenChangeComplete={actions.onOpenChangeComplete}
      modal="trap-focus"
    >
      <DialogTrigger {...props(styles.editBtn)}>
        <EditIcon />
        <span>プロフィールを編集</span>
      </DialogTrigger>
      <DialogBackdrop {...props(styles.backdrop)} />
      <DialogContent {...props(styles.dialog)}>
        <div {...props(styles.dialogHeader)}>
          <div {...props(styles.dialogHeading)}>
            <DialogTitle {...props(styles.dialogTitle)}>プロフィールを編集</DialogTitle>
            <DialogDescription {...props(styles.dialogDesc)}>
              表示名と自己紹介は、他のユーザーにも公開されます。
            </DialogDescription>
          </div>
          <DialogClose aria-label="閉じる" {...props(styles.closeBtn)}>
            <CloseIcon />
          </DialogClose>
        </div>

        <form {...props(styles.form)} onSubmit={actions.submit}>
          <Field name="displayName" invalid={state.nameError ? true : undefined}>
            <FieldLabel {...props(styles.label)}>表示名</FieldLabel>
            <Input
              value={state.name}
              onValueChange={actions.updateName}
              maxLength={meta.userNameMax}
              required
              enterKeyHint="next"
              placeholder="表示名"
              {...props(styles.input)}
            />
            <FieldDescription {...props(styles.fieldHint)}>
              {state.nameLength} / {meta.userNameMax}
            </FieldDescription>
            <FieldError match="valueMissing">表示名を入力してください</FieldError>
            {state.nameError ? <FieldError match>{state.nameError}</FieldError> : null}
          </Field>

          <Field name="bio" invalid={state.bioLength > meta.userBioMax ? true : undefined}>
            <FieldLabel {...props(styles.label)}>自己紹介</FieldLabel>
            <Textarea
              value={state.bio}
              onValueChange={actions.updateBio}
              rows={4}
              maxLength={meta.userBioMax}
              placeholder="よく聴くジャンルや、音楽の好みなどを書いてみましょう"
              {...props(styles.textarea)}
            />
            <FieldDescription {...props(styles.fieldHint)}>
              {state.bioLength} / {meta.userBioMax}
            </FieldDescription>
            {state.bioLength > meta.userBioMax ? (
              <FieldError match>自己紹介は {meta.userBioMax} 文字以内で入力してください</FieldError>
            ) : null}
          </Field>

          <div {...props(styles.dialogFooter)}>
            <DialogClose {...props(styles.secondaryBtn)}>キャンセル</DialogClose>
            <Button type="submit" disabled={!state.canSubmit} {...props(styles.primaryBtn)}>
              {state.isUpdating ? "保存中…" : "変更を保存"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProfileEditDialog() {
  return (
    <ProfileEditProvider>
      <ProfileEditDialogContent />
    </ProfileEditProvider>
  );
}

export function ProfileHero() {
  const { state, meta } = useProfile();
  const displayName = state.profile?.name ?? state.user.name;
  const bio = state.profile?.bio ?? state.user.bio;
  const image = state.profile?.image ?? state.user.image;

  return (
    <section aria-label="プロフィール概要" {...props(styles.hero)}>
      <div {...props(styles.heroTop)}>
        <div {...props(styles.identity)}>
          <Avatar role="img" aria-label={displayName} {...props(styles.avatar)}>
            {image ? (
              <AvatarImage
                src={image}
                alt={displayName}
                referrerPolicy="no-referrer"
                {...props(styles.avatarImg)}
              />
            ) : null}
            <AvatarFallback>
              <span aria-hidden="true">{initials(displayName)}</span>
            </AvatarFallback>
          </Avatar>

          <div {...props(styles.nameBlock)}>
            <h1 {...props(styles.name)}>{displayName}</h1>
            <span {...props(styles.handle)}>@{state.user.publicId}</span>
          </div>
        </div>

        <ProfileEditDialog />
      </div>

      {bio ? (
        <p {...props(styles.bio)}>{bio}</p>
      ) : (
        <p {...props(styles.bioEmpty)}>
          自己紹介はまだ設定されていません。よく聴く音楽や気分を書いてみましょう。
        </p>
      )}

      <dl {...props(styles.stats)}>
        <div {...props(styles.statItem)}>
          <dt {...props(styles.statLabel)}>投稿</dt>
          <dd {...props(styles.statValue)}>
            {state.posts.length}
            {state.hasNextPosts ? "+" : ""}
          </dd>
        </div>
        <div {...props(styles.statItem)}>
          <dt {...props(styles.statLabel)}>好きな曲</dt>
          <dd {...props(styles.statValue)}>
            {state.favoriteSongs.length}
            <span {...props(styles.statDenom)}> / {meta.favoriteLimit}</span>
          </dd>
        </div>
        <div {...props(styles.statItem)}>
          <dt {...props(styles.statLabel)}>好きなアーティスト</dt>
          <dd {...props(styles.statValue)}>
            {state.favoriteArtists.length}
            <span {...props(styles.statDenom)}> / {meta.favoriteLimit}</span>
          </dd>
        </div>
      </dl>
    </section>
  );
}

const styles = create({
  hero: {
    display: "flex",
    flexDirection: "column",
    gap: gap.group,
    padding: inset.hero,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    // プロフィールの下に並ぶカード（Apple Music、好きな曲）と同じ角丸にそろえる。
    borderRadius: corner.card,
    cornerShape: "squircle",
  },
  heroTop: {
    display: "flex",
    flexWrap: "wrap",
    gap: gap.stack,
    alignItems: "center",
    justifyContent: "space-between",
  },
  // 60px のアバターに gap.inline（8）では詰まって見えるので、gap.stack（12）を使う。
  identity: {
    display: "flex",
    gap: gap.stack,
    alignItems: "center",
    minWidth: 0,
  },
  avatar: {
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    width: {
      default: 60,
      [chatMedia.compact]: 52,
    },
    height: {
      default: 60,
      [chatMedia.compact]: 52,
    },
    overflow: "hidden",
    fontSize: textSize.title3,
    fontWeight: 600,
    lineHeight: textLeading.title3,
    backgroundColor: t.hover,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.full,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  },
  nameBlock: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  name: {
    margin: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: {
      default: textSize.title2,
      [chatMedia.compact]: textSize.title3,
    },
    fontWeight: 600,
    lineHeight: {
      default: textLeading.title2,
      [chatMedia.compact]: textLeading.title3,
    },
    letterSpacing: "-0.02em",
    whiteSpace: "nowrap",
  },
  handle: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  bio: {
    margin: 0,
    fontSize: textSize.subheadline,
    lineHeight: textLeading.subheadline,
    color: t.text,
    wordBreak: "break-word",
    whiteSpace: "pre-wrap",
  },
  bioEmpty: {
    margin: 0,
    fontSize: textSize.footnote,
    lineHeight: textLeading.footnote,
    color: t.muted,
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: gap.inline,
    // 区切り線の上（hero の gap.group）と下を同じ間隔にする。
    paddingTop: gap.group,
    margin: 0,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  statItem: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
  },
  statLabel: {
    fontSize: textSize.caption2,
    fontWeight: 500,
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  statValue: {
    margin: 0,
    fontSize: textSize.headline,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.headline,
    letterSpacing: "-0.02em",
  },
  statDenom: {
    fontSize: textSize.caption1,
    fontWeight: 400,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  editBtn: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: 34,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    cursor: "pointer",
    backgroundColor: {
      default: t.surfaceElevated,
      ":hover": {
        default: t.surfaceElevated,
        [chatMedia.hover]: t.hover,
      },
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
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
    top: {
      default: 0,
      [chatMedia.compact]: "max(12px, env(safe-area-inset-top, 0px))",
    },
    bottom: {
      default: 0,
      [chatMedia.compact]: "auto",
    },
    width: "min(480px, calc(100vw - 24px))",
    maxHeight: "min(84dvh, 720px)",
    padding: inset.dialog,
    marginTop: {
      default: "auto",
      [chatMedia.compact]: 0,
    },
    marginBottom: {
      default: "auto",
      [chatMedia.compact]: 0,
    },
    overflowY: "auto",
    overscrollBehavior: "contain",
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
      default: "none",
    },
    transformOrigin: {
      default: "center",
      [chatMedia.compact]: "top center",
    },
    transition: {
      default: `opacity 200ms ${motion.easeOut}, transform 200ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 150ms ease",
    },
  },
  dialogHeader: {
    display: "flex",
    gap: gap.stack,
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: gap.group,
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
    letterSpacing: "-0.01em",
  },
  dialogDesc: {
    margin: 0,
    fontSize: {
      default: textSize.footnote,
      [chatMedia.compact]: textSize.caption1,
    },
    lineHeight: {
      default: textLeading.footnote,
      [chatMedia.compact]: textLeading.caption1,
    },
    color: t.muted,
  },
  closeBtn: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    width: 30,
    height: 30,
    padding: 0,
    color: t.muted,
    cursor: "pointer",
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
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
      default: `transform 150ms ${motion.easeOut}, background-color 140ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: gap.group,
  },
  label: {
    display: "block",
    marginBottom: space.px8,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.text,
  },
  input: {
    width: "100%",
    height: 38,
    paddingBlock: 0,
    // 文字の左端を、下の自己紹介の欄（inset.compact）にそろえる。
    paddingInline: inset.compact,
    fontSize: {
      default: textSize.subheadline,
      [chatMedia.touch]: textSize.callout,
    },
    lineHeight: {
      default: textLeading.subheadline,
      [chatMedia.touch]: textLeading.callout,
    },
    color: t.text,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
  textarea: {
    width: "100%",
    maxHeight: {
      default: null,
      [chatMedia.compact]: 88,
    },
    padding: inset.compact,
    fontFamily: "inherit",
    fontSize: {
      default: textSize.subheadline,
      [chatMedia.touch]: textSize.callout,
    },
    lineHeight: {
      default: textLeading.subheadline,
      [chatMedia.touch]: textLeading.callout,
    },
    color: t.text,
    resize: "vertical",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
  fieldHint: {
    marginTop: space.px4,
    marginBottom: 0,
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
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
    backgroundColor: {
      default: "transparent",
      ":hover": {
        default: "transparent",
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
  primaryBtn: {
    height: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    color: t.primaryFg,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    backgroundColor: t.primary,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.control,
    cornerShape: "squircle",
    opacity: {
      default: 1,
      ":disabled": 0.4,
    },
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 150ms ${motion.easeOut}, opacity 140ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
});
