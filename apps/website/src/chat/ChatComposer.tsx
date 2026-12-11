import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import type { PostVisibility } from "db/constants";
import { useCallback, useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { defineCompound } from "#/lib/compound";
import { artworkUrl } from "#/lib/musickit";
import { useMediaQuery } from "#/lib/use-media-query";
import { motion } from "#/motion.stylex";
import { PreviewToggle } from "#/songs/PreviewToggle";
import { useChat } from "./ChatContext";
import { ChatDraftAssist } from "./ChatDraftAssist";
import { ChatEmptyHints } from "./ChatEmptyHints";
import { ChatSongPicker } from "./ChatSongPicker";
import { useDraftAssist } from "./DraftAssistContext";
import {
  ArrowUpIcon,
  CloseIcon,
  EyeIcon,
  EyeSlashIcon,
  MusicNoteIcon,
  PlusIcon,
  SparklesIcon,
} from "./icons";
import { chatMedia, chatTokens as t } from "./tokens.stylex";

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

/**
 * 次に送る感想の公開範囲を選ぶ。開いた目が「全員に公開」、斜線の入った目が「非公開」。
 * 二つを並べて選ばれている方を塗るので、もう一方に切り替えられることが見て分かる。
 * 形と色は、左に並ぶ ListeningComposer.ModeSwitch と同じにする。
 */
function VisibilitySwitch() {
  const { state, actions } = useChat();

  return (
    <SegmentedControl
      aria-label="公開範囲"
      value={state.visibility}
      onValueChange={(next) => {
        if (next === "public" || next === "private") {
          actions.setVisibility(next);
        }
      }}
      {...props(styles.visibilitySwitch)}
    >
      <SegmentedControlIndicator {...props(styles.visibilityIndicator)} />
      <VisibilityOption value="public" label="全員に公開">
        <EyeIcon />
      </VisibilityOption>
      <VisibilityOption value="private" label="非公開">
        <EyeSlashIcon />
      </VisibilityOption>
    </SegmentedControl>
  );
}

/** 公開範囲の選択肢を一つ描く。アイコンだけを見せ、label は読み上げとホバー時の説明に使う。 */
function VisibilityOption({
  value,
  label,
  children,
}: {
  value: PostVisibility;
  label: string;
  children: ReactNode;
}) {
  return (
    <SegmentedControlItem
      value={value}
      aria-label={label}
      render={(itemProps, itemState) => (
        <button
          type="button"
          title={label}
          {...itemProps}
          {...props(styles.visibilityBtn, itemState.checked && styles.visibilityBtnActive)}
        />
      )}
    >
      {children}
    </SegmentedControlItem>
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
    gap: {
      default: 8,
      [chatMedia.compact]: 4,
    },
  },
  attachment: {
    display: "inline-flex",
    gap: {
      default: 10,
      [chatMedia.compact]: 8,
    },
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    // ジャケット写真から枠までの間隔を上下左右で揃え、角丸はジャケットの角丸 + padding にする。
    padding: {
      default: 6,
      [chatMedia.compact]: 4,
    },
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: {
      default: 12,
      [chatMedia.compact]: 10,
    },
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
    borderRadius: 6,
  },
  attachmentMeta: {
    display: "flex",
    flexDirection: "column",
    gap: 1,
    minWidth: 0,
  },
  attachmentTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  attachmentArtist: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: 12,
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
    paddingBlock: {
      default: 4,
      [chatMedia.compact]: 2,
    },
    // 文字の左端を、上の曲のカードと下のボタンの左端に揃える。
    paddingInline: 0,
    fontFamily: "inherit",
    fontSize: {
      default: 15,
      [chatMedia.touch]: 16,
    },
    lineHeight: {
      default: 1.55,
      [chatMedia.compact]: 1.45,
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
    gap: 10,
    alignItems: "center",
    justifyContent: "space-between",
  },
  tools: {
    display: "flex",
    gap: 6,
    alignItems: "center",
  },
  toolBtn: {
    display: "inline-flex",
    gap: {
      default: 6,
      [chatMedia.compact]: 4,
    },
    alignItems: "center",
    height: {
      default: 32,
      [chatMedia.compact]: 30,
    },
    paddingBlock: 0,
    paddingInline: {
      default: 11,
      [chatMedia.compact]: 10,
    },
    fontSize: {
      default: 13,
      [chatMedia.compact]: 12,
    },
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
      default: `transform 160ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  // visibilitySwitch・visibilityIndicator・visibilityBtn は ListeningComposer.ModeSwitch と同じ値。
  // ボタンはアイコンだけなので、幅を固定する。
  visibilitySwitch: {
    position: "relative",
    display: "inline-flex",
    gap: 2,
    padding: 2,
    pointerEvents: "auto",
    backgroundColor: t.bg,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: 9999,
    isolation: "isolate",
  },
  // 位置は left ではなく transform で動かす（レイアウトを計算し直さずに GPU で動く）。
  // 二つの選択肢は同じ幅なので、幅は動かさない。
  visibilityIndicator: {
    position: "absolute",
    top: "var(--segmented-control-indicator-top)",
    left: 0,
    zIndex: -1,
    width: "var(--segmented-control-indicator-width)",
    height: "var(--segmented-control-indicator-height)",
    backgroundColor: t.primary,
    borderRadius: 9999,
    transform: "translateX(var(--segmented-control-indicator-left))",
    transition: {
      default: `transform 180ms ${motion.easeInOut}`,
      [chatMedia.reducedMotion]: "none",
      // 最初に置かれたとき（data-activation-direction="none"）は動かさない。
      // 「曲だけを記録」から戻ったときなど、作り直された直後に左端から滑ってくるのを防ぐ。
      ':is([data-activation-direction="none"])': "none",
    },
  },
  visibilityBtn: {
    display: "grid",
    placeItems: "center",
    width: 36,
    height: 26,
    padding: 0,
    color: t.muted,
    touchAction: "manipulation",
    cursor: "pointer",
    backgroundColor: "transparent",
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 9999,
    // 背景が着くのと同時に色が変わるよう、背景と同じ長さと曲線にする。
    transition: {
      default: `color 180ms ${motion.easeInOut}`,
      [chatMedia.reducedMotion]: "none",
    },
  },
  visibilityBtnActive: {
    color: t.primaryFg,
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
    gap: {
      default: 10,
      [chatMedia.compact]: 8,
    },
    alignItems: "center",
  },
  counter: {
    fontSize: 12,
    fontVariantNumeric: "tabular-nums",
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
