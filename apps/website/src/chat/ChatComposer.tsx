import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import {
  Menu,
  MenuContent,
  MenuGroupLabel,
  MenuItemIcon,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { Textarea } from "@ui-sdk/react/textarea";
import type { PostVisibility } from "db/constants";
import { useCallback, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { defineCompound } from "compound";
import { artworkUrl } from "#/lib/musickit";
import { useMediaQuery } from "#/lib/use-media-query";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { useChat } from "./ChatContext";
import { ChatDraftAssist } from "./ChatDraftAssist";
import { ChatEmptyHints } from "./ChatEmptyHints";
import { ChatSongPicker } from "./ChatSongPicker";
import { useDraftAssist } from "./DraftAssistContext";
import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  GlobeIcon,
  LockIcon,
  MusicNoteIcon,
  PlusIcon,
  SparklesIcon,
} from "./icons";
import { chatMedia, chatTokens as t } from "./tokens.stylex";
import { textLeading, textSize } from "#/design/typography.stylex";

function Form({ children }: { children: ReactNode }) {
  const { actions } = useChat();
  const { submit } = actions;

  return (
    <form
      {...props(styles.form)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {children}
    </form>
  );
}

/** 選択中の曲のチップ。曲が選ばれていなければ何も描画しない。 */
function Attachment() {
  const { state, actions } = useChat();
  const song = state.selectedSong;
  if (!song) {
    return null;
  }
  const { name, artistName, artwork } = song.attributes;

  return (
    <div {...props(styles.attachment)}>
      {artwork ? (
        <img
          {...props(styles.attachmentArt)}
          src={artworkUrl(artwork.url, 80)}
          alt=""
          width={36}
          height={36}
        />
      ) : (
        <div {...props(styles.attachmentArt, styles.artFallback)} aria-hidden="true">
          <MusicNoteIcon />
        </div>
      )}
      <div {...props(styles.attachmentMeta)}>
        <span {...props(styles.attachmentTitle)}>{name}</span>
        <span {...props(styles.attachmentArtist)}>{artistName}</span>
      </div>
      <PreviewToggle song={song} title={name} style={styles.iconBtn} />
      <Button
        type="button"
        {...props(styles.iconBtn)}
        aria-label={`${name} の選択を解除`}
        onClick={actions.clearSong}
      >
        <CloseIcon />
      </Button>
    </div>
  );
}

const copy = {
  full: {
    label: "曲への感想を入力（@ または / で曲を検索）",
    withSong: "この曲への感想を書く…（Enter で送信、Shift+Enter で改行）",
    withoutSong: "@ または / に続けて曲名・アーティスト名で検索し、感想を書く…",
  },
  compact: {
    label: "曲への感想を入力",
    withSong: "この曲への感想を書く…",
    withoutSong: "曲を選んで感想を書く…",
  },
};

/** 感想の入力欄。曲検索メニューが開いている間は、候補の移動・確定のキー操作も受け持つ。 */
function Input() {
  const { state, actions, meta } = useChat();
  const { state: assistState } = useDraftAssist();
  const compact = useMediaQuery("(max-width: 540px)");
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const isMobile = compact || coarsePointer;
  const text = compact ? copy.compact : copy.full;
  const { menuOpen, songs, highlightedIndex } = state;
  const localTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { registerTextarea } = actions;
  const isComposingRef = useRef(false);
  const compositionEndedAtRef = useRef(0);
  const handleTextareaRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      localTextareaRef.current = el;
      registerTextarea(el);
    },
    [registerTextarea],
  );

  // Safari では compositionend が keydown(Enter) より先に発火するため、直後の Enter も変換確定として扱う。
  const isImeComposing = (event: KeyboardEvent<HTMLTextAreaElement>) =>
    event.nativeEvent.isComposing ||
    isComposingRef.current ||
    event.keyCode === 229 ||
    event.key === "Process" ||
    performance.now() - compositionEndedAtRef.current < 50;

  // 1行以内はコンパクトな minHeight のまま保ち、2行目以降で maxHeight まで自動で広げる。
  useLayoutEffect(() => {
    const el = localTextareaRef.current;
    if (!el) {
      return;
    }
    if (!state.draft) {
      el.style.height = "";
      el.style.overflowY = "hidden";
      return;
    }

    el.style.height = "0px";
    const computed = window.getComputedStyle(el);
    const minHeight = Number.parseFloat(computed.minHeight) || 30;
    const computedMax = Number.parseFloat(computed.maxHeight);
    const maxHeight = Number.isFinite(computedMax) ? computedMax : 200;

    if (el.scrollHeight <= minHeight + 2) {
      el.style.height = "";
      el.style.overflowY = "hidden";
      return;
    }

    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [state.draft, state.selectedSong, compact]);

  return (
    <Textarea
      ref={handleTextareaRef}
      {...props(styles.textarea)}
      aria-label={text.label}
      aria-controls={menuOpen ? meta.pickerId : undefined}
      enterKeyHint={menuOpen ? "search" : isMobile ? "enter" : "send"}
      placeholder={
        state.selectedSong ? assistState.placeholderText || text.withSong : text.withoutSong
      }
      rows={1}
      value={state.draft}
      onFocus={() => {
        actions.setInputFocused(true);
        if (!state.selectedSong && !menuOpen) {
          actions.openSongSearch("@");
        }
      }}
      onBlur={() => actions.setInputFocused(false)}
      onCompositionStart={() => {
        isComposingRef.current = true;
        actions.setComposing(true);
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
        compositionEndedAtRef.current = performance.now();
        actions.setComposing(false);
      }}
      onValueChange={(value) => actions.updateDraft(value)}
      onKeyDown={(event) => {
        if (menuOpen) {
          if (event.key === "Escape") {
            event.preventDefault();
            actions.dismissSongSearch();
            return;
          }
          if (event.key === "ArrowDown" && songs.length > 0) {
            event.preventDefault();
            actions.moveHighlight(1);
            return;
          }
          if (event.key === "ArrowUp" && songs.length > 0) {
            event.preventDefault();
            actions.moveHighlight(-1);
            return;
          }
          if (
            (event.key === "Enter" || event.key === "Tab") &&
            !event.shiftKey &&
            !isImeComposing(event) &&
            songs.length > 0
          ) {
            const target = songs[highlightedIndex];
            if (target?.attributes.isrc) {
              event.preventDefault();
              actions.selectSong(target);
            }
            return;
          }
        }

        if (
          !isMobile &&
          event.key === "Enter" &&
          !event.shiftKey &&
          !isImeComposing(event) &&
          !menuOpen
        ) {
          event.preventDefault();
          actions.submit();
        }
      }}
    />
  );
}

function Toolbar({ children }: { children: ReactNode }) {
  return <div {...props(styles.toolbar)}>{children}</div>;
}

function ToolGroup({ children }: { children: ReactNode }) {
  return <div {...props(styles.tools)}>{children}</div>;
}

function PickSongButton() {
  const { actions } = useChat();

  return (
    <Button
      type="button"
      {...props(styles.toolBtn)}
      aria-label="曲を検索して添付"
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => actions.openSongSearch("@")}
    >
      <PlusIcon />
      <span>曲を選ぶ</span>
    </Button>
  );
}

function AssistButton() {
  const { state, actions, meta } = useDraftAssist();

  return (
    <Button
      type="button"
      {...props(styles.toolBtn, styles.assistBtn)}
      aria-label={`感想のヒントを表示（残り${state.remainingCount}回）`}
      disabled={!state.canRequestAssist}
      onMouseDown={(event) => event.preventDefault()}
      onClick={actions.requestAssist}
    >
      <SparklesIcon />
      {state.isLoading ? (
        <span>考え中…</span>
      ) : (
        <span>
          {/* 狭い画面では送信ボタンが入力欄からはみ出さないよう、短い表記にする */}
          <span {...props(styles.assistLabelLong)}>感想を書き足すヒント</span>
          <span {...props(styles.assistLabelShort)}>ヒント</span> ({state.remainingCount}/
          {meta.maxAssistCount})
        </span>
      )}
    </Button>
  );
}

/** 文字数カウンターと送信ボタン。 */
function Submit() {
  const { state, meta } = useChat();
  const overLimit = state.length > meta.maxLength;

  return (
    <div {...props(styles.submitGroup)}>
      <span {...props(styles.counter, overLimit && styles.counterOver)}>
        {state.length} / {meta.maxLength}
      </span>
      <Button
        type="submit"
        {...props(styles.sendBtn, state.canSubmit && styles.sendBtnEnabled)}
        aria-label="感想を送信"
        disabled={!state.canSubmit}
      >
        <ArrowUpIcon />
      </Button>
    </div>
  );
}

/** 公開範囲の選択肢。だれが読めるかを、名前と一文の説明で伝える。 */
const VISIBILITY_OPTIONS: Array<{
  value: PostVisibility;
  label: string;
  description: string;
  icon: ReactNode;
}> = [
  {
    value: "public",
    label: "全員に公開",
    description: "プロフィール・検索・似た感想に出ます",
    icon: <GlobeIcon />,
  },
  {
    value: "private",
    label: "自分だけ",
    description: "あなたにだけ見えます",
    icon: <LockIcon />,
  },
];

/**
 * 次に送る感想の公開範囲を選ぶ。今の公開範囲を地球または鍵と文字で見せ、押すとメニューで選び直せる。
 * 目のアイコンは「画面の表示を切り替える」と読まれやすいので使わない。
 * 隣の ListeningComposer.ModeSwitch（モードの切り替え）と区別するため、日付の選択と同じチップの形にする。
 */
function VisibilitySwitch() {
  const { state, actions } = useChat();
  const current =
    VISIBILITY_OPTIONS.find((option) => option.value === state.visibility) ?? VISIBILITY_OPTIONS[0];

  return (
    <Menu>
      <MenuTrigger
        aria-label={`公開範囲を変更（現在: ${current.label}）`}
        {...props(styles.visibilityTrigger)}
      >
        {current.icon}
        <span>{current.label}</span>
        <ChevronDownIcon />
      </MenuTrigger>
      <MenuContent side="top" align="end" sideOffset={8} {...props(styles.visibilityMenu)}>
        <MenuRadioGroup
          value={state.visibility}
          onValueChange={(next) => {
            if (next === "public" || next === "private") {
              actions.setVisibility(next);
            }
          }}
        >
          <MenuGroupLabel {...props(styles.visibilityMenuLabel)}>公開範囲</MenuGroupLabel>
          {VISIBILITY_OPTIONS.map((option) => (
            <MenuRadioItem
              key={option.value}
              value={option.value}
              closeOnSelect
              {...props(styles.visibilityItem)}
            >
              <MenuItemIcon {...props(styles.visibilityItemIcon)}>{option.icon}</MenuItemIcon>
              <span {...props(styles.visibilityItemText)}>
                <span {...props(styles.visibilityItemTitle)}>{option.label}</span>
                <span {...props(styles.visibilityItemDesc)}>{option.description}</span>
              </span>
              <MenuItemIndicator {...props(styles.visibilityItemCheck)}>
                <CheckIcon />
              </MenuItemIndicator>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

export const ChatComposer = defineCompound({
  Form,
  DraftAssist: ChatDraftAssist,
  EmptyHints: ChatEmptyHints,
  SongPicker: ChatSongPicker,
  Attachment,
  Input,
  Toolbar,
  ToolGroup,
  PickSongButton,
  AssistButton,
  Submit,
  VisibilitySwitch,
});

const styles = create({
  form: {
    display: "flex",
    flexDirection: "column",
    // 入力欄の上下の余白（space.px4）と足して、要素どうしの見た目の間隔を枠の余白（inset.compact）にそろえる。
    gap: {
      default: gap.inline,
      [chatMedia.compact]: gap.tight,
    },
  },
  attachment: {
    display: "inline-flex",
    gap: gap.inline,
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    // ジャケット写真から枠までの間隔を上下左右で揃え、角丸はジャケットの角丸 + padding（corner.attachment）にする。
    padding: inset.tight,
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.attachment,
    cornerShape: "squircle",
    opacity: {
      "@starting-style": 0,
      default: 1,
    },
    transform: {
      "@starting-style": {
        default: "scale(0.96) translateY(4px)",
        [chatMedia.reducedMotion]: "none",
      },
      default: "scale(1) translateY(0)",
    },
    transformOrigin: "left bottom",
    transition: {
      default: `opacity 180ms ${motion.easeOut}, transform 180ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
  attachmentArt: {
    flexShrink: 0,
    width: {
      default: 36,
      [chatMedia.compact]: 30,
    },
    height: {
      default: 36,
      [chatMedia.compact]: 30,
    },
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  attachmentMeta: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  attachmentTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
    whiteSpace: "nowrap",
  },
  attachmentArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  artFallback: {
    display: "grid",
    placeItems: "center",
    color: t.muted,
    backgroundColor: t.hover,
  },
  iconBtn: {
    display: "grid",
    flexShrink: 0,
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
    borderRadius: 9999,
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
  textarea: {
    width: "100%",
    minHeight: {
      default: 55,
      [chatMedia.compact]: 30,
    },
    maxHeight: {
      default: 200,
      [chatMedia.compact]: 120,
    },
    paddingBlock: space.px4,
    // 文字の左端を、上の曲のカードと下のボタンの左端に揃える。
    paddingInline: 0,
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
    resize: "none",
    outline: {
      default: "none",
      ":focus-visible": "none",
      ":focus": "none",
    },
    backgroundColor: "transparent",
    borderStyle: "none",
    borderWidth: 0,
    boxShadow: "none",
  },
  toolbar: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
  },
  tools: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
  },
  toolBtn: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: {
      default: 32,
      [chatMedia.compact]: 30,
    },
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: {
      default: textSize.footnote,
      [chatMedia.compact]: textSize.caption1,
    },
    fontWeight: 500,
    lineHeight: {
      default: textLeading.footnote,
      [chatMedia.compact]: textLeading.caption1,
    },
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  // 日付の選択（ListeningComposer の datePillTrigger）と同じチップの形にする。
  visibilityTrigger: {
    display: "inline-flex",
    gap: gap.tight,
    alignItems: "center",
    height: 28,
    paddingBlock: 0,
    paddingInline: space.px8,
    fontFamily: "inherit",
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
    color: t.text,
    whiteSpace: "nowrap",
    pointerEvents: "auto",
    cursor: "pointer",
    backgroundColor: {
      default: t.bg,
      ":is([data-open])": t.hover,
      ":hover": {
        default: t.bg,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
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
      default: `transform 150ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  // 押したチップから広がるように、transform-origin をトリガーの位置に合わせる。閉じるときは開くときより短くする。
  visibilityMenu: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    width: "min(300px, calc(100vw - 24px))",
    // 項目（corner.control）を inset.tight で囲み、角丸を corner.menu にして同心にする。
    padding: inset.tight,
    color: t.text,
    // 入力欄の上の帯（ComposerDock.Header）は pointer-events: none で、メニューはその中に描かれる。
    // 受け取らないと、項目を押しても後ろの画面に届き、外を押したとみなされて閉じるだけになる。
    pointerEvents: "auto",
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
      // 動きを減らす設定では、閉じるときも縮めない（opacity だけで消す）。
      [chatMedia.reducedMotion]: "none",
    },
    transformOrigin: "var(--transform-origin)",
    transition: {
      default: `opacity 150ms ${motion.easeOut}, transform 160ms ${motion.easeOut}`,
      ":is([data-ending-style])": `opacity 120ms ${motion.easeOut}, transform 120ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
  // 左端を項目のアイコンの左端（inset.snug）にそろえる。
  visibilityMenuLabel: {
    paddingBlock: space.px4,
    paddingInline: inset.snug,
    fontSize: textSize.caption2,
    fontWeight: 600,
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  visibilityItem: {
    display: "grid",
    gridTemplateColumns: "16px 1fr 14px",
    gap: gap.inline,
    alignItems: "start",
    padding: inset.snug,
    cursor: "pointer",
    outline: "none",
    backgroundColor: {
      default: "transparent",
      ":is([data-highlighted])": t.hover,
    },
    borderRadius: corner.control,
    cornerShape: "squircle",
  },
  visibilityItemIcon: {
    display: "grid",
    placeItems: "center",
    height: 18,
    color: t.muted,
  },
  visibilityItemText: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  visibilityItemTitle: {
    fontSize: textSize.footnote,
    fontWeight: 600,
    lineHeight: textLeading.footnote,
  },
  visibilityItemDesc: {
    fontSize: textSize.caption1,
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  visibilityItemCheck: {
    // ui-sdk は indicator を absolute で置くので、grid の右の列に戻す。
    position: "static",
    display: "grid",
    placeItems: "center",
    height: 18,
    color: t.primary,
  },
  assistLabelLong: {
    display: {
      default: "inline",
      [chatMedia.compact]: "none",
    },
  },
  assistLabelShort: {
    display: {
      default: "none",
      [chatMedia.compact]: "inline",
    },
  },
  assistBtn: {
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    opacity: {
      default: 1,
      ":disabled": 0.45,
    },
  },
  submitGroup: {
    display: "flex",
    flexShrink: 0,
    gap: gap.inline,
    alignItems: "center",
  },
  counter: {
    fontSize: textSize.caption1,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    color: t.muted,
  },
  counterOver: {
    fontWeight: 600,
    color: t.danger,
  },
  sendBtn: {
    display: "grid",
    placeItems: "center",
    width: {
      default: 34,
      [chatMedia.compact]: 30,
    },
    height: {
      default: 34,
      [chatMedia.compact]: 30,
    },
    padding: 0,
    color: t.primaryFg,
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    backgroundColor: t.primary,
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 9999,
    opacity: {
      default: 1,
      ":disabled": 0.35,
    },
    transition: {
      default: `opacity 150ms ${motion.easeOut}, transform 160ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "opacity 120ms ease",
    },
  },
  sendBtnEnabled: {
    transform: {
      default: null,
      ":active": {
        default: "scale(0.95)",
        [chatMedia.reducedMotion]: "none",
      },
    },
  },
});
