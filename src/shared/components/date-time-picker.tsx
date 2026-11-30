/**
 * DateTimePicker — integrated date + time picker replacing
 * <input type="datetime-local">.
 *
 * Design: clicking the calendar icon opens a split-panel overlay —
 * calendar on the left, time selection on the right. Current time is
 * selected automatically. The two stay in sync: picking a date keeps
 * the chosen time, and changing the time keeps the chosen date.
 *
 * On narrow viewports (e.g. the browser-action popup) the time selector
 * stacks below the calendar so the popover stays within the popup bounds.
 * The popover is portaled to document.body so it is never clipped by an
 * intermediate overflow/transform container.
 *
 * Stores the value as an ISO datetime string (YYYY-MM-DDTHH:mm).
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  X as XIcon,
} from "@shared/icons";
import {
  formatDateDisplay,
  formatPickerDateTime,
  parseISODate,
} from "@shared/utils";
import { Calendar } from "./calendar";

interface DateTimePickerProps {
  /** Current value as ISO datetime string (YYYY-MM-DDTHH:mm) or undefined. */
  value?: string;
  /** Callback with the new ISO datetime string or undefined. */
  onChange: (value: string | undefined) => void;
  /** Accessible label for the field. */
  label?: string;
  /** Placeholder text shown when empty. */
  placeholder?: string;
  /** HTML id for the input. */
  id?: string;
  /** Whether the field is disabled. */
  disabled?: boolean;
  /** Whether the field is required. */
  required?: boolean;
  /** Minimum selectable date (ISO string). */
  minDate?: string;
  /** Maximum selectable date (ISO string). */
  maxDate?: string;
}

export function DateTimePicker({
  value,
  onChange,
  label,
  placeholder = "Select date & time",
  id,
  disabled = false,
  required = false,
  minDate,
  maxDate,
}: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const [displayDate, setDisplayDate] = useState<Date>(() => {
    const parsed = value ? parseISODate(value) : null;
    return parsed ?? new Date();
  });
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(() =>
    value ? parseISODate(value) : undefined,
  );

  const [hours, setHours] = useState<number>((() => {
    const parsed = value ? parseISODate(value) : undefined;
    return parsed ? parsed.getHours() : new Date().getHours();
  })());
  const [minutes, setMinutes] = useState<number>((() => {
    const parsed = value ? parseISODate(value) : undefined;
    return parsed ? parsed.getMinutes() : new Date().getMinutes();
  })());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  // Narrow viewports (e.g. the 380px browser-action popup) stack the time
  // selector below the calendar so the popover fits within the window.
  const stacked = typeof window !== "undefined" && window.innerWidth < 600;

  const min = minDate ? parseISODate(minDate) : undefined;
  const max = maxDate ? parseISODate(maxDate) : undefined;

  // Keep internal selection/time in sync when the external `value` prop
  // changes (e.g. when an edit form is populated after the picker mounted).
  useEffect(() => {
    const parsed = value ? parseISODate(value) : undefined;
    setSelectedDate(parsed);
    setDisplayDate(parsed ?? new Date());
    if (parsed) {
      setHours(parsed.getHours());
      setMinutes(parsed.getMinutes());
    }
  }, [value]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      // The popover is portaled to document.body, so a click can land outside
      // both the trigger container and the popover itself.
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  // Position popover below trigger button, flipping above when there's
  // not enough room below. If it fits neither above nor below (trigger
  // too close to a viewport edge), clamp it so it stays visible instead
  // of being cut off by the popup boundary.
  useEffect(() => {
    if (!open || !buttonRef.current) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    let top = rect.bottom + 6;
    let left = rect.left;
    const popoverHeight = stacked ? 430 : 340;
    const popoverWidth = stacked ? 300 : 520;

    const maxTop = window.innerHeight - popoverHeight - 6;
    if (top + popoverHeight > window.innerHeight) {
      // Try flipping above the trigger
      const flipTop = rect.top - popoverHeight - 6;
      if (flipTop >= 6) {
        top = flipTop;
      } else if (maxTop >= 6) {
        // Neither above nor below fits — clamp to the bottom viewport edge
        top = maxTop;
      }
    }
    if (left + popoverWidth > window.innerWidth) {
      left = window.innerWidth - popoverWidth - 8;
    }
    if (left < 8) left = 8;
    setPosition({ top, left });
  }, [open, stacked]);

  const pad = (n: number): string => n.toString().padStart(2, "0");

  const handleDateSelect = useCallback(
    (day: Date) => {
      setSelectedDate(day);
      setDisplayDate(day);
      // Preserve current time on the new date
      const d = new Date(day);
      d.setHours(hours, minutes, 0, 0);
      onChange(formatPickerDateTime(d));
      setOpen(false);
      inputRef.current?.focus();
    },
    [hours, minutes, onChange],
  );

  const handleMonthChange = useCallback((next: Date) => {
    setDisplayDate(next);
  }, []);

  const handleToggle = useCallback(() => {
    if (disabled) return;
    setOpen((prev) => !prev);
  }, [disabled]);

  const handleClear = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(undefined);
    setSelectedDate(undefined);
    setOpen(false);
  }, [onChange]);

  const commitDateTime = useCallback((h: number, m: number) => {
    const base = selectedDate ?? new Date();
    const d = new Date(base);
    d.setHours(h, m, 0, 0);
    onChange(formatPickerDateTime(d));
  }, [selectedDate, onChange]);

  const handleHoursChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.trim();
    if (val === "") return;
    const num = parseInt(val, 10);
    if (num >= 0 && num <= 23) {
      setHours(num);
      commitDateTime(num, minutes);
    }
  }, [commitDateTime, minutes]);

  const handleMinutesChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.trim();
    if (val === "") return;
    const num = parseInt(val, 10);
    if (num >= 0 && num <= 59) {
      setMinutes(num);
      commitDateTime(hours, num);
    }
  }, [commitDateTime, hours]);

  const handleHoursStep = useCallback((delta: number) => {
    let next = hours + delta;
    if (next < 0) next = 23;
    if (next > 23) next = 0;
    setHours(next);
    commitDateTime(next, minutes);
  }, [hours, minutes, commitDateTime]);

  const handleMinutesStep = useCallback((delta: number) => {
    let next = minutes + delta;
    if (next < 0) next = 59;
    if (next > 59) next = 0;
    setMinutes(next);
    commitDateTime(hours, next);
  }, [hours, minutes, commitDateTime]);

  const displayValue = selectedDate
    ? formatDateDisplay(selectedDate) + ` · ${pad(hours)}:${pad(minutes)}`
    : "";

  return (
    <div
      ref={containerRef}
      className="jt-date-time-picker"
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        gap: 4,
        width: "100%",
      }}
    >
      {label && (
        <label
          className="jt-label"
          htmlFor={id}
          style={{ display: "block", marginBottom: 0 }}
        >
          {label}
          {required && <span style={{ color: "var(--color-danger-fg)", marginLeft: 4 }}>*</span>}
        </label>
      )}
      <div className="jt-date-time-picker-wrapper">
        <div className="jt-date-time-picker-date" style={{ flex: 1, display: "flex", alignItems: "center", gap: 6 }}>
          <input
            ref={inputRef}
            id={id}
            className="jt-input jt-date-time-picker-input"
            type="text"
            readOnly
            disabled={disabled}
            required={required}
            placeholder={placeholder}
            value={displayValue}
            onClick={handleToggle}
            aria-label={label || "Date time picker"}
            aria-haspopup="grid"
            aria-expanded={open}
            style={{
              flex: 1,
              cursor: disabled ? "not-allowed" : "pointer",
              backgroundColor: disabled ? "var(--bg-subtle)" : "var(--bg-surface)",
            }}
          />
          <button
            ref={buttonRef}
            type="button"
            className="jt-btn jt-btn--icon jt-date-picker-button"
            aria-label="Open date & time picker"
            onClick={handleToggle}
            disabled={disabled}
          >
            <CalendarIcon size={16} strokeWidth={2} />
          </button>
          {selectedDate && !disabled && (
            <button
              type="button"
              className="jt-btn jt-btn--ghost jt-btn--icon jt-date-picker-clear"
              aria-label="Clear date time"
              onClick={handleClear}
            >
              <XIcon size={14} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      {open && position && (
        createPortal(
          <div
            ref={popoverRef}
            className={`jt-date-time-picker-popover${stacked ? " jt-dtp-popover--stacked" : ""}`}
            style={{
              position: "fixed",
              top: position.top,
              left: position.left,
              zIndex: 200,
            }}
          >
            {/* Left/top: calendar */}
            <div className={`jt-dtp-panel jt-dtp-panel--calendar${stacked ? " jt-dtp-panel--stacked" : ""}`}>
              <Calendar
                date={displayDate}
                selectedDate={selectedDate}
                minDate={min}
                maxDate={max}
                onDateSelect={handleDateSelect}
                onMonthChange={handleMonthChange}
              />
            </div>

            {/* Right/bottom: time selection */}
            <div className={`jt-dtp-panel jt-dtp-panel--time${stacked ? " jt-dtp-panel--stacked" : ""}`}>
              <div className="jt-dtp-time-header">
                <span className="jt-dtp-time-title">Time</span>
              </div>
              <div className="jt-dtp-time-controls">
                <div className="jt-dtp-time-field">
                  <button
                    type="button"
                    className="jt-btn jt-btn--icon jt-dtp-time-step"
                    aria-label="Decrease hours"
                    onClick={(e) => { e.preventDefault(); handleHoursStep(-1); }}
                  >
                    <ChevronLeft size={14} strokeWidth={2} />
                  </button>
                  <input
                    className="jt-input jt-dtp-time-input"
                    type="text"
                    maxLength={2}
                    value={pad(hours)}
                    onChange={handleHoursChange}
                    disabled={disabled}
                    style={{ width: 40, textAlign: "center" }}
                  />
                  <button
                    type="button"
                    className="jt-btn jt-btn--icon jt-dtp-time-step"
                    aria-label="Increase hours"
                    onClick={(e) => { e.preventDefault(); handleHoursStep(1); }}
                  >
                    <ChevronRight size={14} strokeWidth={2} />
                  </button>
                </div>
                <span className="jt-dtp-time-separator">:</span>
                <div className="jt-dtp-time-field">
                  <button
                    type="button"
                    className="jt-btn jt-btn--icon jt-dtp-time-step"
                    aria-label="Decrease minutes"
                    onClick={(e) => { e.preventDefault(); handleMinutesStep(-1); }}
                  >
                    <ChevronLeft size={14} strokeWidth={2} />
                  </button>
                  <input
                    className="jt-input jt-dtp-time-input"
                    type="text"
                    maxLength={2}
                    value={pad(minutes)}
                    onChange={handleMinutesChange}
                    disabled={disabled}
                    style={{ width: 40, textAlign: "center" }}
                  />
                  <button
                    type="button"
                    className="jt-btn jt-btn--icon jt-dtp-time-step"
                    aria-label="Increase minutes"
                    onClick={(e) => { e.preventDefault(); handleMinutesStep(1); }}
                  >
                    <ChevronRight size={14} strokeWidth={2} />
                  </button>
                </div>
              </div>
              <div className="jt-dtp-time-hint">
                Selected time applies to the chosen date.
              </div>
            </div>
          </div>,
          document.body,
        )
      )}
    </div>
  );
}
