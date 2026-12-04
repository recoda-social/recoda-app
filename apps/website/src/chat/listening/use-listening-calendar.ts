import { useCallback, useState } from "react";
import { getTodayDateKey, parseDateKey, shiftDateKey } from "./calendar-utils";

// カレンダーで選んでいる日・表示している月・展開状態をまとめて持つ hook である。
export function useListeningCalendar() {
  const [todayKey] = useState(() => getTodayDateKey());
  const [initialParts] = useState(() => parseDateKey(todayKey));

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [visibleYear, setVisibleYear] = useState(initialParts.year);
  const [visibleMonthIndex, setVisibleMonthIndex] = useState(initialParts.monthIndex);
  const [calendarExpanded, setCalendarExpanded] = useState(false);
  const [shelfExpanded, setShelfExpanded] = useState(false);

  const selectDate = useCallback((dateKey: string) => {
    const parts = parseDateKey(dateKey);
    setSelectedDate(dateKey);
    setVisibleYear(parts.year);
    setVisibleMonthIndex(parts.monthIndex);
    setShelfExpanded(false);
  }, []);

  const toggleShelfExpanded = useCallback(() => {
    setShelfExpanded((prev) => !prev);
  }, []);

  const shiftWeek = useCallback(
    (deltaWeeks: number) => {
      selectDate(shiftDateKey(selectedDate, deltaWeeks * 7));
    },
    [selectDate, selectedDate],
  );

  const shiftMonth = useCallback(
    (deltaMonths: number) => {
      const next = new Date(visibleYear, visibleMonthIndex + deltaMonths, 1);
      setVisibleYear(next.getFullYear());
      setVisibleMonthIndex(next.getMonth());
    },
    [visibleMonthIndex, visibleYear],
  );

  return {
    todayKey,
    selectedDate,
    visibleYear,
    visibleMonthIndex,
    calendarExpanded,
    shelfExpanded,
    selectDate,
    shiftWeek,
    shiftMonth,
    setCalendarExpanded,
    setShelfExpanded,
    toggleShelfExpanded,
  };
}
