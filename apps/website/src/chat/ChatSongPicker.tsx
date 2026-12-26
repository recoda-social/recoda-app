import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import { useEffect, useRef } from "react";
import { artworkUrl } from "#/lib/musickit";
import { corner, gap, inset, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { useChat } from "./ChatContext";
import { MusicNoteIcon } from "./icons";
import { chatMedia, chatPopover, chatTokens as t } from "./tokens.stylex";
import { useComposerPopoverHeight } from "./use-composer-popover-height";
import { textLeading, textSize } from "#/design/typography.stylex";

/** @ / で開く曲の検索候補ポップオーバー。メニューが閉じている間は何も描画しない。 */
export function ChatSongPicker() {
  const { state, actions, meta } = useChat();
  const { menuOpen, searchQuery, keyboardOpen, songs, songsLoading, highlightedIndex } = state;
  const listRef = useRef<HTMLDivElement | null>(null);
  const maxHeight = useComposerPopoverHeight({
    open: menuOpen,
    keyboardOpen,
    composerEl: meta.composerEl,
    composerRef: meta.composerRef,
  });

  // コンポーザーの外側を押したら閉じる。
  useEffect(() => {
    const composerEl = meta.composerEl ?? meta.composerRef.current;
    if (!menuOpen || !composerEl) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !composerEl.contains(event.target)) {
        actions.dismissSongSearch();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [actions, meta.composerEl, meta.composerRef, menuOpen]);

  useEffect(() => {
    const listEl = listRef.current;
    const item = listEl?.children[highlightedIndex];
    if (!listEl || !(item instanceof HTMLElement)) {
      return;
    }
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    const viewTop = listEl.scrollTop;
    const viewBottom = viewTop + listEl.clientHeight;
    if (itemTop < viewTop) {
      listEl.scrollTop = itemTop;
    } else if (itemBottom > viewBottom) {
      listEl.scrollTop = itemBottom - listEl.clientHeight;
    }
  }, [highlightedIndex]);

  if (!menuOpen) {
    return null;
  }

  return (
    <div
      id={meta.pickerId}
      aria-label="曲の検索候補"
      {...props(styles.triggerPopover, styles.triggerPopoverMaxHeight(maxHeight))}
    >
      <div role="status" aria-live="polite" {...props(styles.triggerStatus)}>
        {songsLoading
          ? "曲を検索中…"
          : songs.length > 0
            ? `${songs.length} 件の曲`
            : state.selectedSong
              ? "曲名やアーティスト名を入力して絞り込む"
              : "まずは曲を検索して選択してください"}
      </div>

      {!songsLoading && songs.length === 0 ? (
        <div {...props(styles.triggerEmpty)}>
          {!searchQuery
            ? "曲名やアーティスト名を入力してください"
            : `「${searchQuery}」に一致する曲が見つかりません`}
        </div>
      ) : null}

      {songs.length > 0 ? (
        <div ref={listRef} {...props(styles.triggerList)}>
          {songs.map((song, index) => {
            const { name, artistName, artwork, isrc } = song.attributes;
            const disabled = !isrc;
            return (
              <Button
                key={song.id}
                type="button"
                disabled={disabled}
                {...props(
                  styles.triggerItem,
                  index === highlightedIndex && styles.triggerItemHighlighted,
                  disabled && styles.triggerItemDisabled,
                )}
                onMouseEnter={() => actions.highlightSong(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => actions.selectSong(song)}
              >
                <span {...props(styles.triggerItemIcon)} aria-hidden="true">
                  {artwork ? (
                    <img
                      src={artworkUrl(artwork.url, 72)}
                      alt=""
                      width={36}
                      height={36}
                      {...props(styles.triggerArt)}
                    />
                  ) : (
                    <span {...props(styles.triggerArt, styles.artFallback)}>
                      <MusicNoteIcon />
                    </span>
                  )}
                </span>
                <span {...props(styles.triggerItemText)}>
                  <span {...props(styles.triggerItemTitle)}>{name}</span>
                  <span {...props(styles.triggerItemSub)}>{artistName}</span>
                </span>
                {disabled ? <span {...props(styles.triggerBadge)}>選択不可</span> : null}
              </Button>
            );
          })}
        </div>
      ) : null}

      {keyboardOpen && songs.length > 0 ? (
        <div {...props(styles.triggerFooter)}>
          <Button
            type="button"
            {...props(styles.expandResultsBtn)}
            aria-label="キーボードを閉じて検索結果を広く表示する"
            onClick={() => meta.textareaRef.current?.blur()}
          >
            検索結果を広く表示
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const styles = create({
  artFallback: {
    display: "grid",
    placeItems: "center",
    color: t.muted,
    backgroundColor: t.hover,
  },
  triggerPopover: {
    position: "absolute",
    bottom: `calc(100% + ${chatPopover.sideOffset}px)`,
    left: 0,
    zIndex: 50,
    display: "flex",
    flexDirection: "column",
    gap: gap.tight,
    width: {
      default: "min(500px, calc(100vw - 32px))",
      [chatMedia.compact]: "100%",
    },
    maxHeight: chatPopover.maxHeight,
    // 曲の行（corner.row）を inset.snug で囲み、角丸を corner.popover にして同心にする。
    padding: inset.snug,
    overflow: "hidden",
    color: t.text,
    colorScheme: "light dark",
    backgroundColor: t.surfaceElevated,
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: corner.popover,
    cornerShape: "squircle",
    boxShadow: t.shadow,
  },
  triggerPopoverMaxHeight: (maxHeight: number) => ({
    maxHeight,
  }),
  // 左端を曲の行のジャケットの左端（inset.snug）にそろえる。
  triggerStatus: {
    flexShrink: 0,
    paddingBlock: space.px4,
    paddingInline: inset.snug,
    fontSize: {
      default: textSize.caption1,
      [chatMedia.compact]: textSize.caption2,
    },
    lineHeight: {
      default: textLeading.caption1,
      [chatMedia.compact]: textLeading.caption2,
    },
    color: t.muted,
  },
  triggerFooter: {
    flexShrink: 0,
    // 区切り線から下のボタンまでを、ボタンから枠までと同じ inset.snug にする。
    paddingTop: inset.snug,
    borderTopColor: t.border,
    borderTopStyle: "solid",
    borderTopWidth: 1,
  },
  expandResultsBtn: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    minHeight: 36,
    paddingBlock: 0,
    paddingInline: space.px12,
    fontSize: textSize.footnote,
    fontWeight: 500,
    lineHeight: textLeading.footnote,
    color: t.text,
    cursor: "pointer",
    backgroundColor: {
      default: t.surface,
      ":hover": {
        default: t.surface,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    // 枠（corner.popover）から inset.snug 内側なので、曲の行と同じ corner.row にして同心にする。
    borderRadius: corner.row,
    cornerShape: "squircle",
    transform: {
      default: null,
      ":active": {
        default: "scale(0.98)",
        [chatMedia.reducedMotion]: "none",
      },
    },
    transition: {
      default: `transform 150ms ${motion.easeOut}, background-color 120ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  triggerEmpty: {
    padding: inset.card,
    fontSize: {
      default: textSize.footnote,
      [chatMedia.compact]: textSize.caption1,
    },
    lineHeight: {
      default: textLeading.footnote,
      [chatMedia.compact]: textLeading.caption1,
    },
    color: t.muted,
    textAlign: "center",
  },
  triggerList: {
    position: "relative",
    display: "flex",
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: "column",
    gap: gap.tight,
    minHeight: 0,
    overflowY: "auto",
    overscrollBehaviorY: "contain",
  },
  triggerItem: {
    display: "flex",
    flexShrink: 0,
    gap: gap.inline,
    alignItems: "center",
    width: "100%",
    height: "auto",
    // 行の高さはジャケット写真 + 上下の inset.snug で決め、写真から枠までを上下左右でそろえる。
    padding: inset.snug,
    fontFamily: "inherit",
    color: "inherit",
    textAlign: "left",
    cursor: "pointer",
    userSelect: "none",
    backgroundColor: {
      default: "transparent",
      ":active": t.highlight,
    },
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: corner.row,
    cornerShape: "squircle",
    transition: `background-color 100ms ${motion.easeOut}`,
  },
  triggerItemHighlighted: {
    backgroundColor: t.highlight,
  },
  triggerItemDisabled: {
    cursor: "not-allowed",
    opacity: 0.48,
  },
  triggerItemIcon: {
    display: "flex",
    flexShrink: 0,
  },
  triggerArt: {
    width: {
      default: 36,
      [chatMedia.compact]: 32,
    },
    height: {
      default: 36,
      [chatMedia.compact]: 32,
    },
    objectFit: "cover",
    borderRadius: corner.art,
    cornerShape: "squircle",
  },
  triggerItemText: {
    display: "flex",
    flex: "1",
    flexDirection: "column",
    gap: space.px2,
    minWidth: 0,
  },
  triggerItemTitle: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: {
      default: textSize.subheadline,
      [chatMedia.compact]: textSize.footnote,
    },
    fontWeight: 500,
    lineHeight: {
      default: textLeading.subheadline,
      [chatMedia.compact]: textLeading.footnote,
    },
    whiteSpace: "nowrap",
  },
  triggerItemSub: {
    flexShrink: 1,
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontSize: {
      default: textSize.caption1,
      [chatMedia.compact]: textSize.caption2,
    },
    lineHeight: {
      default: textLeading.caption1,
      [chatMedia.compact]: textLeading.caption2,
    },
    color: t.muted,
    whiteSpace: "nowrap",
  },
  triggerBadge: {
    flexShrink: 0,
    paddingBlock: space.px2,
    paddingInline: space.px8,
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
    color: t.muted,
    backgroundColor: t.hover,
    borderRadius: corner.controlSmall,
    cornerShape: "squircle",
  },
});
