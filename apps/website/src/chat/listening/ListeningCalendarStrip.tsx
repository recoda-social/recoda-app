import { create, props } from "@stylexjs/stylex";
import { Button } from "@ui-sdk/react/button";
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
} from "@ui-sdk/react/calendar";
import { defineCompound } from "compound";
import { useMemo } from "react";
import type { ReactNode } from "react";
import type { ListeningLogView } from "#/lib/listening-logs";
import { artworkUrl } from "#/lib/musickit";
import { corner, gap, inset, radius, space } from "#/design/layout.stylex";
import { motion } from "#/motion.stylex";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, MusicNoteIcon } from "../icons";
import { chatMedia, chatTokens as t } from "../tokens.stylex";
import {
  formatJapaneseDate,
  formatMonthHeading,
  getWeekContaining,
  WEEKDAY_LABELS,
} from "./calendar-utils";
import { useListeningLog } from "./ListeningLogContext";
import { textLeading, textSize } from "#/design/typography.stylex";

function CoverTile({ song, size }: { song: ListeningLogView["song"]; size: number }) {
  if (song.artworkUrl) {
    return (
      <img
        src={artworkUrl(song.artworkUrl, size * 2)}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        {...props(styles.coverImg)}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span aria-hidden="true" {...props(styles.coverFallback)} style={{ width: size, height: size }}>
      <MusicNoteIcon />
    </span>
  );
}

function CompactCovers({ entries }: { entries: ReadonlyArray<ListeningLogView> }) {
  if (entries.length === 0) {
    return null;
  }
  if (entries.length === 1) {
    return <CoverTile song={entries[0].song} size={16} />;
  }
  if (entries.length === 2) {
    return (
      <>
        <CoverTile song={entries[0].song} size={15} />
        <span {...props(styles.compactOverlap)}>
          <CoverTile song={entries[1].song} size={15} />
        </span>
      </>
    );
  }
  return (
    <>
      <CoverTile song={entries[0].song} size={15} />
      <span {...props(styles.extraCompact)}>+{entries.length - 1}</span>
    </>
  );
}

function CalendarTopBarRoot({ children }: { children: ReactNode }) {
  return <div {...props(styles.topRow)}>{children}</div>;
}

function CalendarTopBarHeading({ children }: { children: ReactNode }) {
  return (
    <div {...props(styles.headingGroup)}>
      <CalendarIcon />
      {children}
    </div>
  );
}

function CalendarTopBarNav({ children }: { children: ReactNode }) {
  return <div {...props(styles.navGroup)}>{children}</div>;
}

function CalendarTopBarActions({ children }: { children: ReactNode }) {
  const { state, actions } = useListeningLog();
  const { todayKey, selectedDate } = state;

  return (
    <div {...props(styles.rightActions)}>
      {selectedDate !== todayKey ? (
        <Button
          type="button"
          onClick={() => actions.selectDate(todayKey)}
          {...props(styles.actionBtn)}
        >
          今日
        </Button>
      ) : null}
      {children}
    </div>
  );
}

const CalendarTopBar = defineCompound({
  Root: CalendarTopBarRoot,
  Heading: CalendarTopBarHeading,
  Nav: CalendarTopBarNav,
  Actions: CalendarTopBarActions,
});

/** 月表示の 1 日分のマスに並べるジャケット。広い画面では 2 枚と残りの数、狭い画面では重ねた小さなジャケットを出す。 */
function MonthDayCovers({ entries }: { entries: ReadonlyArray<ListeningLogView> }) {
  return (
    <div {...props(styles.matrixVisual)}>
      <span {...props(styles.visualDesktop)}>
        {entries.slice(0, 2).map((item, idx) => (
          <span key={item.id} {...props(idx > 0 && styles.miniOverlap)}>
            <CoverTile song={item.song} size={18} />
          </span>
        ))}
        {entries.length > 2 ? (
          <span {...props(styles.extraDesktop)}>+{entries.length - 2}</span>
        ) : null}
      </span>
      <span {...props(styles.visualCompact)}>
        <CompactCovers entries={entries} />
      </span>
    </div>
  );
}

function MonthCalendarView() {
  const { state, actions } = useListeningLog();
  const { todayKey, selectedDate, visibleYear, visibleMonthIndex, logsByDate } = state;
  const visibleMonthIso = `${visibleYear}-${String(visibleMonthIndex + 1).padStart(2, "0")}`;

  return (
    <Calendar
      mode="single"
      locale="ja-JP"
      weekStartsOn={0}
      fixedWeeks
      showOutsideDays
      today={todayKey}
      value={selectedDate}
      onValueChange={(next) => {
        if (typeof next === "string") {
          actions.selectDate(next);
        }
      }}
      month={visibleMonthIso}
      onMonthChange={(next) => {
        const [yearStr, monthStr] = next.split("-");
        const nextYear = Number(yearStr);
        const nextMonthIndex = Number(monthStr) - 1;
        if (Number.isFinite(nextYear) && Number.isFinite(nextMonthIndex)) {
          actions.shiftMonth((nextYear - visibleYear) * 12 + (nextMonthIndex - visibleMonthIndex));
        }
      }}
      {...props(styles.monthCalendar)}
    >
      <CalendarTopBar.Root>
        <CalendarTopBar.Heading>
          <CalendarHeading {...props(styles.monthText)} />
          <CalendarTopBar.Nav>
            <CalendarPrevious aria-label="前の月" {...props(styles.navIconBtn)}>
              <ChevronLeftIcon />
            </CalendarPrevious>
            <CalendarNext aria-label="次の月" {...props(styles.navIconBtn)}>
              <ChevronRightIcon />
            </CalendarNext>
          </CalendarTopBar.Nav>
        </CalendarTopBar.Heading>

        <CalendarTopBar.Actions>
          <Button
            type="button"
            onClick={() => actions.setCalendarExpanded(false)}
            {...props(styles.actionBtn)}
          >
            週表示
          </Button>
        </CalendarTopBar.Actions>
      </CalendarTopBar.Root>

      <CalendarGrid {...props(styles.monthMatrix)}>
        <CalendarWeekdays>
          {(index) => <CalendarWeekday index={index} {...props(styles.matrixWeekday)} />}
        </CalendarWeekdays>
        <CalendarWeeks>
          {(cell) => {
            const entries = logsByDate.get(cell.date) ?? [];
            const dayNum = Number(cell.date.slice(8));
            return (
              <CalendarDay
                value={cell.date}
                aria-label={`${formatJapaneseDate(cell.date)}（${entries.length}曲）`}
                {...props(styles.matrixDayTd)}
              >
                {(dayState) => (
                  <div
                    {...props(
                      styles.matrixCell,
                      dayState.outside && styles.cellMuted,
                      dayState.selected && styles.cellSelected,
                    )}
                  >
                    <span {...props(styles.dayBadge, dayState.today && styles.dayToday)}>
                      {dayNum}
                    </span>
                    <MonthDayCovers entries={entries} />
                  </div>
                )}
              </CalendarDay>
            );
          }}
        </CalendarWeeks>
      </CalendarGrid>
    </Calendar>
  );
}

function WeekCalendarView() {
  const { state, actions } = useListeningLog();
  const { todayKey, selectedDate, visibleYear, visibleMonthIndex, logsByDate } = state;

  const weekCells = useMemo(
    () => getWeekContaining(selectedDate, todayKey),
    [selectedDate, todayKey],
  );

  return (
    <>
      <CalendarTopBar.Root>
        <CalendarTopBar.Heading>
          <span {...props(styles.monthText)}>
            {formatMonthHeading(visibleYear, visibleMonthIndex)}
          </span>
          <CalendarTopBar.Nav>
            <Button
              type="button"
              aria-label="前の週"
              onClick={() => actions.shiftWeek(-1)}
              {...props(styles.navIconBtn)}
            >
              <ChevronLeftIcon />
            </Button>
            <Button
              type="button"
              aria-label="次の週"
              onClick={() => actions.shiftWeek(1)}
              {...props(styles.navIconBtn)}
            >
              <ChevronRightIcon />
            </Button>
          </CalendarTopBar.Nav>
        </CalendarTopBar.Heading>

        <CalendarTopBar.Actions>
          <Button
            type="button"
            onClick={() => actions.setCalendarExpanded(true)}
            {...props(styles.actionBtn)}
          >
            月全体
          </Button>
        </CalendarTopBar.Actions>
      </CalendarTopBar.Root>
      <div {...props(styles.weekRow)}>
        {weekCells.map((cell) => {
          const entries = logsByDate.get(cell.dateKey) ?? [];
          const isSelected = cell.dateKey === selectedDate;
          return (
            <Button
              key={cell.dateKey}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${formatJapaneseDate(cell.dateKey)}（${entries.length}曲）`}
              onClick={() => actions.selectDate(cell.dateKey)}
              {...props(styles.weekCell, isSelected && styles.cellSelected)}
            >
              <div {...props(styles.weekCellTop)}>
                <span {...props(styles.weekDayLabel)}>{WEEKDAY_LABELS[cell.weekday]}</span>
                <span {...props(styles.dayBadge, cell.isToday && styles.dayToday)}>{cell.day}</span>
              </div>
              <div {...props(styles.weekVisual)}>
                <span {...props(styles.visualDesktop)}>
                  {entries.slice(0, 3).map((item, idx) => (
                    <span key={item.id} {...props(idx > 0 && styles.miniOverlap)}>
                      <CoverTile song={item.song} size={20} />
                    </span>
                  ))}
                  {entries.length > 3 ? (
                    <span {...props(styles.extraDesktop)}>+{entries.length - 3}</span>
                  ) : null}
                </span>
                <span {...props(styles.visualCompact)}>
                  <CompactCovers entries={entries} />
                </span>
              </div>
            </Button>
          );
        })}
      </div>
    </>
  );
}

export function ListeningCalendarStrip() {
  const { state } = useListeningLog();

  return (
    <section {...props(styles.strip)} aria-label="聴いた曲カレンダー">
      <div {...props(styles.inner)}>
        {state.calendarExpanded ? <MonthCalendarView /> : <WeekCalendarView />}
      </div>
    </section>
  );
}

const styles = create({
  // 入力欄（ComposerDock）が通常フローのまま複数行で上方向へ伸びたとき、
  // カレンダー側が下端から縮んでキーボード裏への押し出しを防ぐ（#115）。
  // ChatWorkspace の単一 upperStage 合成レイヤー内で描画される（#114 / #115）。
  strip: {
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: "auto",
    minHeight: 0,
    overflow: "clip",
    backgroundColor: t.surface,
    borderBottomColor: t.border,
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
  },
  // 画面上部の帯で、入力欄が伸びたときに縮む側なので、上下は詰めて inset.snug にする。
  // 左右は画面の端からの余白なので、ComposerDock や会話の列と同じ inset.page にそろえる。
  inner: {
    display: "flex",
    flexDirection: "column",
    gap: gap.inline,
    width: "min(100%, 760px)",
    paddingBlock: inset.snug,
    paddingRight: `max(${inset.page}, env(safe-area-inset-right, 0px))`,
    paddingLeft: `max(${inset.page}, env(safe-area-inset-left, 0px))`,
    marginBlock: 0,
    marginInline: "auto",
  },
  topRow: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    justifyContent: "space-between",
  },
  headingGroup: {
    display: "flex",
    gap: gap.inline,
    alignItems: "center",
    minWidth: 0,
  },
  monthCalendar: {
    display: "flex",
    flexDirection: "column",
    gap: gap.inline,
    // ui-sdk の calendar ルートは align-items: center なので、上段の行が中身の幅に縮んで中央に寄り、
    // 週表示と月表示でボタンの位置がずれる。stretch で週表示と同じ全幅にそろえる。
    alignItems: "stretch",
    width: "100%",
    padding: 0,
    backgroundColor: "transparent",
    borderStyle: "none",
    borderWidth: 0,
    borderRadius: 0,
  },
  monthText: {
    margin: 0,
    fontSize: textSize.footnote,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.footnote,
  },
  navGroup: {
    display: "inline-flex",
    gap: space.px2,
    alignItems: "center",
  },
  navIconBtn: {
    display: "grid",
    placeItems: "center",
    width: 26,
    height: 26,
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
      default: `transform 150ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  rightActions: {
    display: "inline-flex",
    gap: gap.inline,
    alignItems: "center",
  },
  actionBtn: {
    height: 26,
    paddingBlock: 0,
    paddingInline: space.px8,
    fontSize: textSize.caption1,
    fontWeight: 500,
    lineHeight: textLeading.caption1,
    color: t.text,
    cursor: "pointer",
    backgroundColor: {
      default: t.bg,
      ":hover": {
        default: t.bg,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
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
      default: `transform 150ms ${motion.easeOut}, background-color 150ms ${motion.easeOut}`,
      [chatMedia.reducedMotion]: "background-color 120ms ease",
    },
  },
  weekRow: {
    display: "grid",
    gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
    // 月表示のマスどうしの間隔（monthMatrix の borderSpacing）と同じにする。
    gap: gap.tight,
  },
  weekCell: {
    display: "flex",
    flexDirection: "column",
    gap: 0,
    alignItems: "stretch",
    justifyContent: "space-between",
    minWidth: 0,
    height: "auto",
    minHeight: {
      default: 50,
      [chatMedia.compact]: 44,
    },
    // 枠から中身までの余白は上下左右で同じにする。狭い画面では 7 列のマスが 48px ほどの幅になり、
    // inset.snug では中身が入らないため space.px4 に絞る。
    padding: {
      default: space.px8,
      [chatMedia.compact]: space.px4,
    },
    overflow: "hidden",
    fontFamily: "inherit",
    color: t.text,
    textAlign: "left",
    cursor: "pointer",
    backgroundColor: {
      default: t.bg,
      ":hover": {
        default: t.bg,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    // ジャケット（corner.artSmall）と同心になるよう、角丸はジャケットの角丸 + padding にする。
    borderRadius: {
      default: radius.r12,
      [chatMedia.compact]: radius.r8,
    },
    cornerShape: "squircle",
    transition: "background-color 150ms ease, border-color 150ms ease",
  },
  weekCellTop: {
    display: "flex",
    gap: gap.tight,
    alignItems: "center",
    justifyContent: "flex-start",
    height: 16,
  },
  weekDayLabel: {
    fontSize: textSize.caption2,
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  weekVisual: {
    display: "flex",
    alignItems: "center",
    justifyContent: {
      default: "flex-start",
      [chatMedia.compact]: "center",
    },
    minWidth: 0,
    minHeight: 20,
    marginTop: space.px2,
    overflow: "hidden",
  },
  monthMatrix: {
    width: "100%",
    tableLayout: "fixed",
    borderSpacing: gap.tight,
    borderCollapse: "separate",
  },
  matrixWeekday: {
    width: "auto",
    height: "auto",
    paddingBlock: space.px2,
    paddingInline: space.px4,
    fontSize: textSize.caption2,
    fontWeight: 600,
    lineHeight: textLeading.caption2,
    color: t.muted,
    textAlign: {
      default: "left",
      [chatMedia.compact]: "center",
    },
  },
  matrixDayTd: {
    width: "auto",
    height: "auto",
    padding: 0,
    verticalAlign: "top",
    backgroundColor: "transparent",
    borderRadius: 0,
  },
  matrixCell: {
    display: "flex",
    flexDirection: "column",
    gap: space.px2,
    alignItems: {
      default: "flex-start",
      [chatMedia.compact]: "center",
    },
    width: "100%",
    minWidth: 0,
    minHeight: {
      default: 42,
      [chatMedia.compact]: 38,
    },
    // 6 週分の行が縦に並ぶので、狭い画面では余白を space.px2 に絞って月表示の高さを抑える。
    padding: {
      default: space.px4,
      [chatMedia.compact]: space.px2,
    },
    overflow: "hidden",
    fontFamily: "inherit",
    color: t.text,
    textAlign: "left",
    cursor: "pointer",
    backgroundColor: {
      default: t.bg,
      ":hover": {
        default: t.bg,
        [chatMedia.hover]: t.hover,
      },
      ":active": t.hover,
    },
    borderColor: t.border,
    borderStyle: "solid",
    borderWidth: 1,
    // ジャケット（corner.artSmall）+ padding（space.px4）で同心にする。
    borderRadius: radius.r8,
    cornerShape: "squircle",
    transition: "background-color 150ms ease, border-color 150ms ease",
  },
  cellMuted: {
    opacity: 0.4,
  },
  cellSelected: {
    borderColor: t.primary,
    boxShadow: `0 0 0 1px ${t.primary}`,
  },
  dayBadge: {
    display: "inline-grid",
    placeItems: "center",
    minWidth: 16,
    height: 16,
    paddingInline: space.px2,
    fontSize: textSize.caption1,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption1,
    borderRadius: radius.full,
  },
  dayToday: {
    color: t.primaryFg,
    backgroundColor: t.primary,
  },
  matrixVisual: {
    display: "flex",
    alignItems: "center",
    justifyContent: {
      default: "flex-start",
      [chatMedia.compact]: "center",
    },
    maxWidth: "100%",
    minHeight: 18,
    overflow: "hidden",
  },
  visualDesktop: {
    display: {
      default: "inline-flex",
      [chatMedia.compact]: "none",
    },
    alignItems: "center",
  },
  visualCompact: {
    display: {
      default: "none",
      [chatMedia.compact]: "inline-flex",
    },
    alignItems: "center",
    minWidth: 0,
  },
  // 重ねたジャケットのずらし幅。18〜20px のジャケットは 8、15px のジャケットは 4 だけ重ねる。
  miniOverlap: {
    marginLeft: -8,
  },
  compactOverlap: {
    marginLeft: -4,
  },
  extraDesktop: {
    marginLeft: space.px4,
    fontSize: textSize.caption2,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption2,
    color: t.muted,
  },
  extraCompact: {
    marginLeft: space.px4,
    fontSize: textSize.caption2,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    lineHeight: textLeading.caption2,
    color: t.muted,
    whiteSpace: "nowrap",
  },
  coverImg: {
    display: "block",
    flexShrink: 0,
    objectFit: "cover",
    borderRadius: corner.artSmall,
    cornerShape: "squircle",
  },
  coverFallback: {
    display: "grid",
    flexShrink: 0,
    placeItems: "center",
    color: t.muted,
    backgroundColor: t.hover,
    borderRadius: corner.artSmall,
    cornerShape: "squircle",
  },
});
