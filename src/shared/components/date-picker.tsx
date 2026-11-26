/**
 * DatePicker — custom date picker replacing native <input type="date">.
 *
 * Features:
 * - Calendar overlay that opens on button click (not on focus, avoiding mobile issues)
 * - Keyboard navigation: Arrow keys move focus, Enter/Space select, Escape closes
 * - Click outside to close
 * - Min/max date bounds
 * - Displays formatted date in the input field (e.g. "Oct 15, 2026")
 * - Stores value as ISO date string (YYYY-MM-DD)
 * - Fixed-position overlay so it never gets clipped by extension popup boundaries
 * - WCAG 2.1 AA: ARIA labels, role="grid", aria-selected, focus management
 */

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, X as XIcon } from "@shared/icons";
import {
  formatDateDisplay,
  formatPickerDate,
  parseISODate,
} from "@shared/utils";
import { Calendar } from "./calendar";

interface DatePickerProps {
  /** Current value as ISO date string (YYYY-MM-DD) or undefined. */
  value?: string;
  /** Callback with the new ISO date string or undefined. */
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

export function DatePicker({
  value,
  onChange,
  label,
  placeholder = "Select a date",
  id,
  disabled = false,
  required = false,
  minDate,
  maxDate,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [displayDate, setDisplayDate] = useState<Date>(() => {
    const parsed = value ? parseISODate(value) : null;
    return parsed ?? new Date();
  });
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(() =>
    value ? parseISODate(value) : undefined,
  );

  const inputRef = useRef<HTMLInputElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  const min = minDate ? parseISODate(minDate) : undefined;
  const max = maxDate ? parseISODate(maxDate) : undefined;

  // Keep internal selection in sync when the external `value` prop changes
  // (e.g. when an edit form is populated after the picker has mounted).
  useEffect(() => {
    const parsed = value ? parseISODate(value) : undefined;
    setSelectedDate(parsed);
    setDisplayDate(parsed ?? new Date());
  }, [value]);

  // Close on Escape, outside click
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      // With the popover portaled to document.body, a click can land outside
      // both the trigger container and the popover itself.
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  // Position the popover below the trigger button when opened
  useEffect(() => {
    if (!open || !buttonRef.current) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    // Default: place below the button, aligned left
    let top = rect.bottom + 6;
    let left = rect.left;

    // Check if it fits vertically below; if not, place above
    const popoverHeight = 320; // approximate calendar height
    if (top + popoverHeight > window.innerHeight && rect.top - popoverHeight > 0) {
      top = rect.top - popoverHeight - 6;
    }

    // Check horizontal bounds
    const popoverWidth = 280;
    if (left + popoverWidth > window.innerWidth) {
      left = window.innerWidth - popoverWidth - 8;
    }
    if (left < 8) left = 8;

    setPosition({ top, left });
  }, [open]);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value.trim();
      if (!raw) {
        onChange(undefined);
        setSelectedDate(undefined);
        return;
      }
      const parsed = parseISODate(raw);
      if (parsed) {
        const iso = formatPickerDate(parsed);
        onChange(iso);
        setSelectedDate(parsed);
        setDisplayDate(parsed);
      }
    },
    [onChange],
  );

  const handleDateSelect = useCallback(
    (day: Date) => {
      const iso = formatPickerDate(day);
      onChange(iso);
      setSelectedDate(day);
      setDisplayDate(day);
      setOpen(false);
      inputRef.current?.focus();
    },
    [onChange],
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

  const displayValue = selectedDate
    ? formatDateDisplay(selectedDate)
    : "";

  return (
    <div
      ref={containerRef}
      className="jt-date-picker"
      style={{ position: "relative", display: "inline-flex", flexDirection: "column", gap: 4, width: "100%" }}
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
      <div
        className="jt-date-picker-wrapper"
        style={{
          position: "relative",
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}
      >
        <input
          ref={inputRef}
          id={id}
          className="jt-input jt-date-picker-input"
          type="text"
          readOnly
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          value={displayValue}
          onChange={handleInputChange}
          onClick={handleToggle}
          aria-label={label || "Date picker"}
          aria-haspopup="grid"
          aria-expanded={open}
          aria-controls={id ? `${id}-calendar` : undefined}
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
          aria-label="Open date picker"
          onClick={handleToggle}
          disabled={disabled}
        >
          <CalendarIcon size={16} strokeWidth={2} />
        </button>
        {selectedDate && !disabled && (
          <button
            type="button"
            className="jt-btn jt-btn--ghost jt-btn--icon jt-date-picker-clear"
            aria-label="Clear date"
            onClick={handleClear}
          >
            <XIcon size={14} strokeWidth={2} />
          </button>
        )}
      </div>

      {open && position && (
        createPortal(
          <div
            ref={popoverRef}
            className="jt-date-picker-popover"
            style={{
              position: "fixed",
              top: position.top,
              left: position.left,
              zIndex: 200,
            }}
          >
            <Calendar
              date={displayDate}
              selectedDate={selectedDate}
              minDate={min}
              maxDate={max}
              onDateSelect={handleDateSelect}
              onMonthChange={handleMonthChange}
            />
          </div>,
          document.body,
        )
      )}
    </div>
  );
}
