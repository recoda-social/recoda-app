import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Textarea } from "@ui-sdk/react/textarea";
import type { ReactNode } from "react";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import type { ManagedProfile } from "#/lib/admin";
import { useRootBackground } from "#/lib/use-root-background";
import { motion } from "#/motion.stylex";
import { ArrowLeftIcon } from "#/profile/icons";
import { TopbarProfileSwitch } from "#/profile-switch/ProfileSwitch";
import { AppShell } from "#/shell/AppShell";
import { AppToasts } from "#/shell/AppToasts";
import { defineCompound } from "compound";
import { useAdmin } from "./AdminContext";
import { AdminProvider } from "./AdminProvider";

// ---- 代理のプロフィールを作る入力欄 ----

/** 入力欄の枠。送ると、入力した表示名と自己紹介でプロフィールを作る。 */
function CreateForm({ children }: { children: ReactNode }) {
  const { actions } = useAdmin();
  return (
    <form
      aria-label="プロフィールを作る"
      onSubmit={(event) => {
        event.preventDefault();
        actions.createProfile();
      }}
      {...props(styles.card, styles.form)}
    >
      {children}
    </form>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h2 {...props(styles.cardTitle)}>{children}</h2>;
}

function NameField() {
  const { state, actions, meta } = useAdmin();
  return (
    <Field name="name" invalid={state.createError ? true : undefined}>
      <FieldLabel {...props(styles.label)}>表示名</FieldLabel>
      <Input
        value={state.draftName}
        onValueChange={actions.updateDraftName}
        maxLength={meta.userNameMax}
        required
        autoComplete="off"
        {...props(styles.input)}
      />
      <FieldDescription {...props(styles.hint)}>
        {state.draftNameLength} / {meta.userNameMax}
      </FieldDescription>
      {state.createError ? (
        <FieldError match {...props(styles.error)}>
          {state.createError}
        </FieldError>
      ) : null}
    </Field>
  );
}

function BioField() {
  const { state, actions, meta } = useAdmin();
  return (
    <Field name="bio">
      <FieldLabel {...props(styles.label)}>自己紹介（省略可）</FieldLabel>
      <Textarea
        value={state.draftBio}
        onValueChange={actions.updateDraftBio}
        rows={3}
        maxLength={meta.userBioMax}
        {...props(styles.textarea)}
      />
      <FieldDescription {...props(styles.hint)}>
        {state.draftBioLength} / {meta.userBioMax}
      </FieldDescription>
    </Field>
  );
}

function CreateActions({ children }: { children: ReactNode }) {
  return <div {...props(styles.formFooter)}>{children}</div>;
}

function CreateSubmit() {
  const { state } = useAdmin();
  return (
    <Button type="submit" disabled={!state.canCreate} {...props(styles.primaryBtn)}>
      {state.isCreating ? "作成中…" : "作る"}
    </Button>
  );
}

// ---- 切り替えられるプロフィールの一覧 ----

function List({ children }: { children: ReactNode }) {
  return (
    <section aria-label="切り替えられるプロフィール" {...props(styles.card)}>
      {children}
    </section>
  );
}

/** 一覧を読んでいる間・読めなかったとき・代理のプロフィールが無いときの表示。 */
function ListStatus() {
  const { state } = useAdmin();
  if (state.listError) {
    return (
      <p role="alert" {...props(styles.error)}>
        {state.listError}
      </p>
    );
  }
  if (state.isListPending) {
    return <p {...props(styles.muted)}>読み込み中…</p>;
  }
  return state.profiles.length === 0 ? (
    <p {...props(styles.muted)}>代理のプロフィールはまだありません。</p>
  ) : null;
}

function Rows({ children }: { children: ReactNode }) {
  return <ul {...props(styles.list)}>{children}</ul>;
}

function Row({ children }: { children: ReactNode }) {
  return <li {...props(styles.row)}>{children}</li>;
}

function RowText({ children }: { children: ReactNode }) {
  return <div {...props(styles.rowText)}>{children}</div>;
}

function RowName({ name, publicId }: { name: string; publicId: string }) {
  return (
    <>
      <span {...props(styles.rowName)}>{name}</span>
      <span {...props(styles.rowHandle)}>@{publicId}</span>
    </>
  );
}

function RowNote({ children }: { children: ReactNode }) {
  return <span {...props(styles.rowNote)}>{children}</span>;
}

function SuspendedNote() {
  return <span {...props(styles.rowNote, styles.error)}>停止中</span>;
}

/** 今操作しているプロフィールの印。 */
function CurrentBadge() {
  return <span {...props(styles.currentBadge)}>操作中</span>;
}

function SwitchButton({ publicId }: { publicId: string }) {
  const { actions } = useAdmin();
  return (
    <Button
      type="button"
      onClick={() => actions.switchTo(publicId)}
      {...props(styles.secondaryBtn)}
    >
      切り替える
    </Button>
  );
}

/** 停止中のプロフィールには切り替えられない。 */
function UnavailableButton() {
  return (
    <Button type="button" disabled {...props(styles.secondaryBtn)}>
      切り替える
    </Button>
  );
}

/** 管理者本人の行。押すと本人に戻る。 */
function OperatorRow() {
  const { state } = useAdmin();
  if (!state.operator) {
    return null;
  }
  const { publicId, name } = state.operator;
  return (
    <Row>
      <RowText>
        <RowName name={name} publicId={publicId} />
        <RowNote>本人</RowNote>
      </RowText>
      {publicId === state.currentPublicId ? <CurrentBadge /> : <SwitchButton publicId={publicId} />}
    </Row>
  );
}

function ManagedRow({ profile }: { profile: ManagedProfile }) {
  const { state } = useAdmin();
  if (profile.suspendedAt !== null) {
    return (
      <Row>
        <RowText>
          <RowName name={profile.name} publicId={profile.publicId} />
          <SuspendedNote />
        </RowText>
        <UnavailableButton />
      </Row>
    );
  }
  return (
    <Row>
      <RowText>
        <RowName name={profile.name} publicId={profile.publicId} />
        {profile.bio ? <RowNote>{profile.bio}</RowNote> : null}
      </RowText>
      {profile.publicId === state.currentPublicId ? (
        <CurrentBadge />
      ) : (
        <SwitchButton publicId={profile.publicId} />
      )}
    </Row>
  );
}

/** 管理者が作った代理のプロフィールの行。 */
function ManagedRows() {
  const { state } = useAdmin();
  return state.profiles.map((profile) => <ManagedRow key={profile.publicId} profile={profile} />);
}

/** 代理のプロフィールを作り、切り替える部品。AdminProvider の中で使う。 */
const ManagedProfiles = defineCompound({
  CreateForm,
  Heading,
  NameField,
  BioField,
  CreateActions,
  CreateSubmit,
  List,
  ListStatus,
  Rows,
  OperatorRow,
  ManagedRows,
});

// ---- 画面 ----

function Page({ children }: { children: ReactNode }) {
  return <div {...props(styles.shell)}>{children}</div>;
}

function Main({ children }: { children: ReactNode }) {
  return <main {...props(styles.main)}>{children}</main>;
}

function Intro() {
  return (
    <div {...props(styles.heading)}>
      <h1 {...props(styles.title)}>代理のプロフィール</h1>
      <p {...props(styles.muted)}>
        Google
        のアカウントを持たないプロフィールです。作ったプロフィールに切り替えると、そのプロフィールとして感想を投稿できます。このプロフィールには、作った管理者のほかは誰もログインできません。
      </p>
    </div>
  );
}

function Topbar() {
  return (
    <AppShell.Topbar style={styles.topbar}>
      <div {...props(styles.leftNav)}>
        <Button render={<Link to="/" />} {...props(styles.secondaryBtn, styles.backBtn)}>
          <ArrowLeftIcon />
          <span>ホーム</span>
        </Button>
        <AppShell.BrandName />
      </div>
      <div {...props(styles.rightNav)}>
        <TopbarProfileSwitch />
        <AppShell.SignOutButton />
      </div>
    </AppShell.Topbar>
  );
}

/** 管理者が、Google のアカウントを持たない代理のプロフィールを作り、切り替える画面。 */
export function AdminScreen() {
  useRootBackground();

  return (
    <AppToasts.Provider>
      <AdminProvider>
        <Page>
          <Topbar />
          <Main>
            <Intro />
            <ManagedProfiles.List>
              <ManagedProfiles.Heading>切り替えられるプロフィール</ManagedProfiles.Heading>
              <ManagedProfiles.ListStatus />
              <ManagedProfiles.Rows>
                <ManagedProfiles.OperatorRow />
                <ManagedProfiles.ManagedRows />
              </ManagedProfiles.Rows>
            </ManagedProfiles.List>
            <ManagedProfiles.CreateForm>
              <ManagedProfiles.Heading>プロフィールを作る</ManagedProfiles.Heading>
              <ManagedProfiles.NameField />
              <ManagedProfiles.BioField />
              <ManagedProfiles.CreateActions>
                <ManagedProfiles.CreateSubmit />
              </ManagedProfiles.CreateActions>
            </ManagedProfiles.CreateForm>
          </Main>
          <AppToasts.Viewport side="bottom" align="end" />
        </Page>
      </AdminProvider>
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
  topbar: {
    position: "sticky",
    top: 0,
  },
  leftNav: {
    display: "flex",
    gap: 12,
    alignItems: "center",
  },
  rightNav: {
    display: "flex",
    gap: 8,
    alignItems: "center",
  },
  main: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
    width: "100%",
    maxWidth: 640,
    paddingBlock: 24,
    paddingInline: {
      default: 20,
      [chatMedia.compact]: 14,
    },
    marginInline: "auto",
  },
  heading: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  title: {
    margin: 0,
    fontSize: 22,
    fontWeight: 600,
    letterSpacing: "-0.02em",
  },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: {
      default: 20,
      [chatMedia.compact]: 16,
    },
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 16,
  },
  cardTitle: {
    margin: 0,
    fontSize: 15,
    fontWeight: 600,
  },
  form: {
    gap: 14,
  },
  label: {
    display: "block",
    marginBottom: 6,
    fontSize: 13,
    fontWeight: 600,
  },
  input: {
    width: "100%",
    height: 38,
    paddingBlock: 0,
    paddingInline: 12,
    fontSize: {
      default: 14,
      [chatMedia.touch]: 16,
    },
    color: t.text,
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 10,
  },
  textarea: {
    width: "100%",
    paddingBlock: 10,
    paddingInline: 12,
    fontFamily: "inherit",
    fontSize: {
      default: 14,
      [chatMedia.touch]: 16,
    },
    lineHeight: 1.55,
    color: t.text,
    resize: "vertical",
    backgroundColor: t.surface,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 10,
  },
  hint: {
    display: "block",
    marginTop: 4,
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
    color: t.muted,
  },
  error: {
    margin: 0,
    fontSize: 12,
    color: t.danger,
  },
  muted: {
    margin: 0,
    fontSize: 13,
    lineHeight: 1.6,
    color: t.muted,
  },
  formFooter: {
    display: "flex",
    justifyContent: "flex-end",
  },
  list: {
    display: "flex",
    flexDirection: "column",
    padding: 0,
    margin: 0,
    listStyle: "none",
  },
  row: {
    display: "flex",
    gap: 12,
    alignItems: "center",
    justifyContent: "space-between",
    paddingBlock: 10,
    borderTopColor: t.border,
    borderTopStyle: {
      default: "solid",
      ":first-child": "none",
    },
    borderTopWidth: 1,
  },
  rowText: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
  },
  rowName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 14,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  rowHandle: {
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
    fontSize: 12,
    color: t.muted,
  },
  rowNote: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 12,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  currentBadge: {
    flexShrink: 0,
    paddingBlock: 4,
    paddingInline: 10,
    fontSize: 12,
    fontWeight: 600,
    color: t.primaryFg,
    backgroundColor: t.primary,
    borderRadius: 9999,
  },
  backBtn: {
    display: "inline-flex",
    gap: 6,
    alignItems: "center",
    height: 30,
    textDecoration: "none",
  },
  secondaryBtn: {
    flexShrink: 0,
    height: 32,
    paddingBlock: 0,
    paddingInline: 12,
    fontSize: 13,
    fontWeight: 500,
    color: t.text,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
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
    opacity: {
      default: 1,
      ":disabled": 0.45,
    },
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
    paddingInline: 18,
    fontSize: 13,
    fontWeight: 600,
    color: t.primaryFg,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    backgroundColor: t.primary,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 10,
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
