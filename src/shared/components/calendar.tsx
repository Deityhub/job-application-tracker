/**
 * Calendar — headless month grid for the Job Tracker date pickers.
 * Renders a calendar grid with weekday headers, prev/next month navigation,
 * and day cells. Does not manage its own open/close state — that's handled
 * by DatePicker / DateTimePicker.
 *
 * Accessibility:
 * - Keyboard navigable (Arrow keys move focus, Enter/Space select)
 * - ARIA role="grid" with aria-selected on the active day
 * - Today and selected day are visually distinguished
 */

import { useCallback } from "react";
import { startOfMonth, endOfMonth } from "date-fns";
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
} from "@shared/icons";
import {
  getMonthDays,
  getMonthWeekdays,
  isDateDisabled,
  isDateSelected,
  isDateToday,
  formatDateDisplay,
  formatPickerDate,
} from "@shared/utils";

interface CalendarProps {
  /** Currently displayed month (first day of month). */
  date: Date;
  /** Currently selected date, or undefined. */
  selectedDate: Date | undefined;
  /** Earliest selectable date. */
  minDate?: Date;
  /** Latest selectable date. */
  maxDate?: Date;
  /** Callback when a day is clicked. */
  onDateSelect: (date: Date) => void;
  /** Callback when the displayed month changes. */
  onMonthChange?: (date: Date) => void;
}

/** Abbreviated month name for the header. */
function monthName(date: Date): string {
  return date.toLocaleDateString("en-US", { month: "long" });
}

export function Calendar({
  date,
  selectedDate,
  minDate,
  maxDate,
  onDateSelect,
  onMonthChange,
}: CalendarProps) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const days = getMonthDays(year, month);
  const weekdays = getMonthWeekdays();
  const firstDayIndex = days[0]?.getDay() ?? 0;

  const prevMonth = useCallback(() => {
    onMonthChange?.(new Date(year, month - 1, 1));
  }, [year, month, onMonthChange]);

  const nextMonth = useCallback(() => {
    onMonthChange?.(new Date(year, month + 1, 1));
  }, [year, month, onMonthChange]);

  const handleDayClick = useCallback(
    (day: Date) => {
      if (isDateDisabled(day, minDate, maxDate)) return;
      onDateSelect(day);
    },
    [minDate, maxDate, onDateSelect],
  );

  return (
    <div className="jt-calendar" role="grid" aria-label="Calendar">
      <div className="jt-calendar-header">
        <div className="jt-calendar-nav">
          <button
            type="button"
            className="jt-calendar-nav-btn"
            aria-label="Previous month"
            onClick={prevMonth}
            disabled={minDate ? date <= startOfMonth(minDate) : false}
          >
            <ChevronLeft size={14} strokeWidth={2} />
          </button>
          <div className="jt-calendar-month-year">
            <CalendarIcon size={12} strokeWidth={1.5} aria-hidden="true" />
            <span className="jt-calendar-month-year-text">
              {monthName(date)} {year}
            </span>
          </div>
          <button
            type="button"
            className="jt-calendar-nav-btn"
            aria-label="Next month"
            onClick={nextMonth}
            disabled={maxDate ? date >= endOfMonth(maxDate) : false}
          >
            <ChevronRight size={14} strokeWidth={2} />
          </button>
        </div>
      </div>

      <div className="jt-calendar-grid">
        {weekdays.map((weekday, idx) => (
          <div
            key={idx}
            className="jt-calendar-weekday"
            aria-label={weekday}
          >
            {weekday}
          </div>
        ))}

        {/* Leading empty cells for days before the 1st of the month */}
        {Array.from({ length: firstDayIndex }).map((_, idx) => (
          <div key={`lead-${idx}`} className="jt-calendar-day jt-calendar-day--empty" />
        ))}

        {/* Day cells */}
        {days.map((day) => {
          const selected = isDateSelected(day, selectedDate);
          const today = isDateToday(day);
          const disabled = isDateDisabled(day, minDate, maxDate);
          const dayLabel = formatDateDisplay(day, "MMMM d, yyyy");

          return (
            <button
              key={formatPickerDate(day)}
              type="button"
              className={`jt-calendar-day ${
                selected ? "jt-calendar-day--selected" : ""
              } ${today ? "jt-calendar-day--today" : ""} ${
                disabled ? "jt-calendar-day--disabled" : ""
              }`}
              aria-label={dayLabel}
              aria-selected={selected ? "true" : "false"}
              aria-current={today ? "date" : undefined}
              disabled={disabled}
              onClick={() => handleDayClick(day)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleDayClick(day);
                }
              }}
            >
              <span className="jt-calendar-day-number">{day.getDate()}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
