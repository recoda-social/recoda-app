import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { USER_NAME_MAX } from "db/constants";
import { useState } from "react";
import { useAuth } from "#/auth/AuthContext";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import { motion } from "#/motion.stylex";
import { useSetDisplayName } from "./use-set-display-name";

function countChars(value: string) {
  return Array.from(value.trim()).length;
}

/**
 * 登録直後に、利用者が自分の表示名を決める画面。
 * 登録時の表示名は仮の名前なので、決めるまでは他の画面を出さない（DisplayNameGate を参照）。
 */
export function DisplayNameSetup() {
  const { state: auth, actions: authActions } = useAuth();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { isSaving, setDisplayName } = useSetDisplayName();

  const nameLength = countChars(name);
  const canSubmit = !isSaving && nameLength > 0 && nameLength <= USER_NAME_MAX;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("表示名を入力してください");
      return;
    }
    if (nameLength > USER_NAME_MAX) {
      setError(`表示名は ${USER_NAME_MAX} 文字以内で入力してください`);
      return;
    }
    void setDisplayName(trimmed).then((failure) => {
      if (failure) {
        setError(failure.message);
      }
    });
  };

  return (
    <main {...props(styles.page)}>
      <section aria-labelledby="display-name-title" {...props(styles.card)}>
        <div {...props(styles.heading)}>
          <h1 id="display-name-title" {...props(styles.title)}>
            表示名を決めましょう
          </h1>
          <p {...props(styles.description)}>
            表示名は、プロフィールと投稿に表示され、他のユーザーにも公開されます。あとからプロフィールで変えられます。
          </p>
        </div>

        <form {...props(styles.form)} onSubmit={submit}>
          <Field name="displayName" invalid={error ? true : undefined}>
            <FieldLabel {...props(styles.label)}>表示名</FieldLabel>
            <Input
              value={name}
              onValueChange={(value) => {
                setName(value);
                setError(null);
              }}
              maxLength={USER_NAME_MAX}
              required
              autoFocus
              autoComplete="nickname"
              enterKeyHint="done"
              {...props(styles.input)}
            />
            <FieldDescription {...props(styles.hint)}>
              {nameLength} / {USER_NAME_MAX}
            </FieldDescription>
            <FieldError match="valueMissing" {...props(styles.error)}>
              表示名を入力してください
            </FieldError>
            {error ? (
              <FieldError match {...props(styles.error)}>
                {error}
              </FieldError>
            ) : null}
          </Field>

          <Button type="submit" disabled={!canSubmit} {...props(styles.primaryBtn)}>
            {isSaving ? "保存中…" : "はじめる"}
          </Button>
        </form>

        <div {...props(styles.footer)}>
          <Button
            type="button"
            onClick={() => void authActions.signOut()}
            {...props(styles.textBtn)}
          >
            ログアウト
          </Button>
          {auth.signOutError ? (
            <p role="alert" {...props(styles.error)}>
              {auth.signOutError.message}
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}

const styles = create({
  page: {
    display: "grid",
    placeItems: "center",
    minHeight: "100dvh",
    paddingBlock: 24,
    paddingInline: {
      default: 24,
      [chatMedia.compact]: 16,
    },
    color: t.text,
    backgroundColor: t.bg,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 20,
    width: "min(420px, 100%)",
    paddingBlock: {
      default: 28,
      [chatMedia.compact]: 22,
    },
    paddingInline: {
      default: 24,
      [chatMedia.compact]: 18,
    },
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 20,
  },
  heading: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  title: {
    margin: 0,
    fontSize: 20,
    fontWeight: 600,
    letterSpacing: "-0.01em",
  },
  description: {
    margin: 0,
    fontSize: 13,
    lineHeight: 1.6,
    color: t.muted,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  label: {
    display: "block",
    marginBottom: 6,
    fontSize: 13,
    fontWeight: 500,
  },
  input: {
    boxSizing: "border-box",
    width: "100%",
    height: 42,
    paddingBlock: 0,
    paddingInline: 12,
    // iOS Safari は 16px 未満の入力欄にフォーカスすると画面を拡大するため、16px にする。
    fontSize: 16,
    color: t.text,
    outline: {
      default: "none",
      ":focus-visible": `2px solid ${t.primary}`,
    },
    outlineOffset: 1,
    backgroundColor: t.surfaceElevated,
    borderColor: t.borderStrong,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 10,
  },
  hint: {
    marginTop: 6,
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
    color: t.muted,
    textAlign: "right",
  },
  error: {
    margin: 0,
    marginTop: 6,
    fontSize: 12,
    color: t.danger,
  },
  primaryBtn: {
    height: 44,
    fontSize: 15,
    fontWeight: 600,
    color: t.primaryFg,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    backgroundColor: t.primary,
    borderStyle: "none",
    borderRadius: 12,
    opacity: {
      default: 1,
      ":disabled": 0.5,
    },
    transform: {
      default: null,
      ":active": {
        default: "scale(0.97)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 160ms ${motion.easeOut}, opacity 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
  footer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  },
  textBtn: {
    paddingBlock: 4,
    paddingInline: 8,
    fontSize: 13,
    color: t.muted,
    textDecorationLine: {
      default: "none",
      ":hover": {
        default: "none",
        [chatMedia.hover]: "underline",
      },
    },
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
  },
});
