import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { SelectField } from "./SelectField";
import "./DateField.css";

// Site-styled replacements for <input type="date"> and <input type="datetime-local">.
// Values stay in the same string formats ("YYYY-MM-DD", "YYYY-MM-DDTHH:mm"), so
// callers and validation do not change. onChange gets { target: { name, value } }.

const POPOVER_WIDTH = 330;
const pad = number => String(number).padStart(2, "0");
const toDateValue = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}
const formatDate = date => date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const formatTime = time => new Date(`2000-01-01T${time}`).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const TIMES = Array.from({ length: 48 }, (_, index) => `${pad(Math.floor(index / 2))}:${index % 2 ? "30" : "00"}`);

function Chevron({ orientation }) {
  return orientation === "left" ? <ChevronLeft size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />;
}

export function DateField({ id, name, value, onChange, placeholder = "Choose a date", disabled, className = "", ...props }) {
  const [open, setOpen] = useState(false);
  const [alignEnd, setAlignEnd] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const popover = useRef(null);
  const popoverId = useId();
  const selected = parseDate(value);

  useLayoutEffect(() => {
    if (!open) return;
    const rect = trigger.current.getBoundingClientRect();
    setAlignEnd(rect.left + POPOVER_WIDTH > window.innerWidth - 12 && rect.right >= POPOVER_WIDTH);
    popover.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const leave = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", leave);
    document.addEventListener("focusin", leave);
    return () => {
      document.removeEventListener("pointerdown", leave);
      document.removeEventListener("focusin", leave);
    };
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={root}
      className={`ui-date ${className}`}
      onKeyDown={event => {
        if (open && event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
      }}
    >
      <button
        ref={trigger}
        type="button"
        id={id}
        className="ui-select ui-date-trigger"
        data-state={open ? "open" : "closed"}
        data-placeholder={selected ? undefined : ""}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"]}
        disabled={disabled}
        onClick={() => setOpen(current => !current)}
      >
        <span className="ui-date-text">{selected ? formatDate(selected) : placeholder}</span>
        <CalendarDays className="ui-date-icon" size={18} aria-hidden="true" />
      </button>
      {name && <input type="hidden" name={name} value={value || ""} />}
      {open && (
        <div ref={popover} id={popoverId} className={`ui-date-popover${alignEnd ? " ui-date-popover--end" : ""}`} role="dialog" aria-label="Choose a date">
          <DayPicker
            mode="single"
            required
            autoFocus
            selected={selected}
            defaultMonth={selected}
            components={{ Chevron }}
            onSelect={date => {
              if (date) onChange?.({ target: { name, value: toDateValue(date) } });
              close();
            }}
          />
        </div>
      )}
    </div>
  );
}

export function DateTimeField({ id, name, value, onChange, timeLabel = "Time", disabled, ...props }) {
  // Holds a date or time picked before the other half, since the value needs both.
  const [partial, setPartial] = useState({ date: "", time: "" });
  const date = value ? value.slice(0, 10) : partial.date;
  const time = value ? value.slice(11, 16) : partial.time;
  const times = time && !TIMES.includes(time) ? [...TIMES, time].sort() : TIMES;

  function update(next) {
    const merged = { date, time, ...next };
    setPartial(merged);
    if (merged.date && merged.time) onChange?.({ target: { name, value: `${merged.date}T${merged.time}` } });
  }

  return (
    <div className="ui-datetime">
      <DateField id={id} value={date} disabled={disabled} onChange={event => update({ date: event.target.value })} {...props} />
      <SelectField value={time} disabled={disabled} aria-label={timeLabel} onChange={event => update({ time: event.target.value })}>
        <option value="">Time</option>
        {times.map(option => <option key={option} value={option}>{formatTime(option)}</option>)}
      </SelectField>
      {name && <input type="hidden" name={name} value={value || ""} />}
    </div>
  );
}
