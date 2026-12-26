import { create, props } from "@stylexjs/stylex";
import { Link } from "@tanstack/react-router";
import {
  Menu as MenuRoot,
  MenuContent,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import type { ReactNode } from "react";
import { CheckIcon, ChevronDownIcon } from "#/chat/icons";
import { chatMedia, chatTokens as t } from "#/chat/tokens.stylex";
import type { ManagedProfile } from "#/lib/admin";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { defineCompound } from "compound";
import { useProfileSwitch } from "./ProfileSwitchContext";
import { textLeading, textSize } from "#/design/typography.stylex";

/** 切り替えを使えるとき（管理者本人か、代理のプロフィールに切り替え中）だけ、children を描く。 */
function Available({ children }: { children: ReactNode }) {
  const { state } = useProfileSwitch();
  return state.isAvailable ? children : null;
}

function Menu({ children }: { children: ReactNode }) {
  return <MenuRoot>{children}</MenuRoot>;
}

/**
 * メニューを開くボタン。代理のプロフィールに切り替えている間は、印を付け、その名前を出す。
 * 誰として投稿するかを取り違えないためである。
 */
function Trigger() {
  const { state } = useProfileSwitch();
  const acting = state.profiles.find((profile) => profile.publicId === state.currentPublicId);

  if (state.isActing) {
    const name = acting?.name ?? "代理のプロフィール";
    return (
      <MenuTrigger
        aria-label={`プロフィールを切り替える（現在: ${name}）`}
        {...props(styles.trigger)}
      >
        <span aria-hidden="true" {...props(styles.actingDot)} />
        <span {...props(styles.triggerLabel)}>代理: {name}</span>
        <ChevronDownIcon />
      </MenuTrigger>
    );
  }
  return (
    <MenuTrigger aria-label="プロフィールを切り替える（現在: 本人）" {...props(styles.trigger)}>
      <span {...props(styles.triggerLabel)}>切り替え</span>
      <ChevronDownIcon />
    </MenuTrigger>
  );
}

function Content({ children }: { children: ReactNode }) {
  return (
    <MenuContent side="bottom" align="end" sideOffset={8} {...props(styles.menu)}>
      {children}
    </MenuContent>
  );
}

/** 選べるプロフィールの並び。選ぶと、そのプロフィールに切り替える。 */
function Options({ children }: { children: ReactNode }) {
  const { state, actions } = useProfileSwitch();
  return (
    <MenuRadioGroup
      value={state.currentPublicId ?? ""}
      onValueChange={(next) => {
        if (typeof next === "string" && next !== "") {
          actions.switchTo(next);
        }
      }}
    >
      <MenuGroupLabel {...props(styles.groupLabel)}>操作するプロフィール</MenuGroupLabel>
      {children}
    </MenuRadioGroup>
  );
}

function OptionBody({ title, description }: { title: string; description: string }) {
  return (
    <>
      <span {...props(styles.itemText)}>
        <span {...props(styles.itemTitle)}>{title}</span>
        <span {...props(styles.itemDesc)}>{description}</span>
      </span>
      <MenuItemIndicator {...props(styles.itemCheck)}>
        <CheckIcon />
      </MenuItemIndicator>
    </>
  );
}

/** 管理者本人に戻る選択肢。 */
function OperatorOption() {
  const { state } = useProfileSwitch();
  if (!state.operator) {
    return null;
  }
  return (
    <MenuRadioItem value={state.operator.publicId} closeOnSelect {...props(styles.item)}>
      <OptionBody title={state.operator.name} description="本人" />
    </MenuRadioItem>
  );
}

function ManagedOption({ profile }: { profile: ManagedProfile }) {
  const suspended = profile.suspendedAt !== null;
  return (
    <MenuRadioItem
      value={profile.publicId}
      disabled={suspended}
      closeOnSelect
      {...props(styles.item)}
    >
      <OptionBody title={profile.name} description={suspended ? "停止中" : "代理のプロフィール"} />
    </MenuRadioItem>
  );
}

/** 管理者が作った代理のプロフィールの選択肢。 */
function ManagedOptions() {
  const { state } = useProfileSwitch();
  return state.profiles.map((profile) => (
    <ManagedOption key={profile.publicId} profile={profile} />
  ));
}

/** 一覧を読んでいる間と、読めなかったときの表示。 */
function Status() {
  const { state } = useProfileSwitch();
  if (state.error) {
    return (
      <p role="alert" {...props(styles.note, styles.error)}>
        {state.error}
      </p>
    );
  }
  return state.isPending ? <p {...props(styles.note)}>読み込み中…</p> : null;
}

function Separator() {
  return <MenuSeparator {...props(styles.separator)} />;
}

/** 代理のプロフィールを作る管理ページへのリンク。 */
function ManageLink() {
  return (
    <MenuItem render={<Link to="/admin" />} {...props(styles.item, styles.linkItem)}>
      プロフィールを管理
    </MenuItem>
  );
}

/** プロフィールを切り替えるメニューの部品。ProfileSwitchProvider の中で使う。 */
const ProfileSwitch = defineCompound({
  Available,
  Menu,
  Trigger,
  Content,
  Options,
  OperatorOption,
  ManagedOptions,
  Status,
  Separator,
  ManageLink,
});

/** 上部のバーに置く、プロフィールを切り替えるメニュー。管理者にだけ出す。 */
export function TopbarProfileSwitch() {
  return (
    <ProfileSwitch.Available>
      <ProfileSwitch.Menu>
        <ProfileSwitch.Trigger />
        <ProfileSwitch.Content>
          <ProfileSwitch.Options>
            <ProfileSwitch.OperatorOption />
            <ProfileSwitch.ManagedOptions />
          </ProfileSwitch.Options>
          <ProfileSwitch.Status />
          <ProfileSwitch.Separator />
          <ProfileSwitch.ManageLink />
        </ProfileSwitch.Content>
      </ProfileSwitch.Menu>
    </ProfileSwitch.Available>
  );
}

const styles = create({
  trigger: {
    display: "inline-flex",
    flexShrink: 0,
    gap: gap.tight,
    alignItems: "center",
    maxWidth: 180,
    height: {
      default: 30,
      [chatMedia.compact]: 28,
    },
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  // 代理で操作している印。ボタンを塗りつぶすと、隣のログアウトより大きく見えるので、形は同じにして印だけを足す。
  actingDot: {
    flexShrink: 0,
    width: 6,
    height: 6,
    backgroundColor: t.primary,
    borderRadius: corner.full,
  },
  triggerLabel: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  // 押したトリガーから広がるように、transform-origin をトリガーの位置に合わせる。
  // 項目（corner.control）を inset.tight で囲むので、角丸は corner.menu にする。項目の間も inset と同じ 4 にする。
  menu: {
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
    width: "min(280px, calc(100vw - 24px))",
    maxHeight: "min(70dvh, var(--available-height))",
    padding: inset.tight,
    overflowY: "auto",
    color: t.text,
    outline: "none",
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.menu,
    cornerShape: "squircle",
    boxShadow: t.shadow,
    opacity: {
      "@starting-style": 0,
      default: 1,
      ":is([data-ending-style])": 0,
    },
    transform: {
      "@starting-style": {
        default: "scale(0.96)",
        [chatMedia.reducedMotion]: "none",
      },
      default: "scale(1)",
      ":is([data-ending-style])": "scale(0.96)",
      [chatMedia.reducedMotion]: "none",
    },
    transformOrigin: "var(--transform-origin)",
    transition: {
      default: `opacity 150ms ${motion.easeOut}, transform 160ms ${motion.easeOut}`,
      ":is([data-ending-style])": `opacity 120ms ${motion.easeOut}, transform 120ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
  groupLabel: {
    // 文字の左端を、項目の文字（inset.snug）にそろえる。
    paddingBlock: space.px4,
    paddingInline: inset.snug,
    fontSize: textSize.caption2,
    fontWeight: 600,
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  item: {
    display: "grid",
    gridTemplateColumns: "1fr 14px",
    gap: gap.inline,
    alignItems: "center",
    padding: inset.snug,
    color: t.text,
    textDecoration: "none",
    cursor: {
      default: "pointer",
      ":is([data-disabled])": "not-allowed",
    },
    outline: "none",
    backgroundColor: {
      default: "transparent",
      ":is([data-highlighted])": t.hover,
    },
    borderRadius: corner.control,
    cornerShape: "squircle",
    opacity: {
      default: 1,
      ":is([data-disabled])": 0.45,
    },
  },
  linkItem: {
    display: "block",
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
  },
  itemText: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  itemTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    whiteSpace: "nowrap",
  },
  itemDesc: {
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  itemCheck: {
    // ui-sdk は indicator を absolute で置くので、grid の右の列に戻す。
    position: "static",
    display: "grid",
    placeItems: "center",
    color: t.primary,
  },
  note: {
    // 文字の左端を、項目の文字（inset.snug）にそろえる。
    paddingBlock: space.px4,
    paddingInline: inset.snug,
    margin: 0,
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  error: {
    color: t.danger,
  },
  separator: {
    height: 1,
    marginBlock: space.px4,
    backgroundColor: t.border,
  },
});
