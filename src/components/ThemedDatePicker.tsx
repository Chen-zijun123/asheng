import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import { localDateKey } from "../models";

type Props = {
  value: string;
  onChange: (date: string) => void;
  ariaLabel: string;
  name?: string;
  required?: boolean;
  className?: string;
  onFocus?: () => void;
};

const validDate = (text: string) => {
  const normalized = text.trim().replace(/[/.年]/g, "-").replace(/月/g, "-").replace(/日/g, "");
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (!match) return "";
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? localDateKey(date) : "";
};

export function ThemedDatePicker({ value, onChange, ariaLabel, name, required, className = "", onFocus }: Props) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date((validDate(value) || localDateKey(new Date())) + "T12:00:00"));
  const [position, setPosition] = useState<CSSProperties>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const top = rect.bottom + 7 + 300 > window.innerHeight ? Math.max(8, rect.top - 306) : rect.bottom + 7;
      setPosition({ position: "fixed", top, left: Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - 286)), zIndex: 1200 });
    };
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node) && !popoverRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  const commit = () => {
    const date = validDate(draft);
    if (date) { onChange(date); setDraft(date); }
    else setDraft(value);
  };
  const choose = (date: Date) => {
    const key = localDateKey(date);
    onChange(key);
    setDraft(key);
    setMonth(new Date(date.getFullYear(), date.getMonth(), 1, 12));
    setOpen(false);
  };
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const days = Array.from({ length: 42 }, (_, index) => new Date(first.getFullYear(), first.getMonth(), index - offset + 1, 12));
  return <div className={"themed-date-picker " + className} ref={rootRef}>
    <input type="text" inputMode="numeric" name={name} aria-label={ariaLabel} placeholder="年-月-日" value={draft} required={required} pattern="[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}" onFocus={onFocus} onChange={(event) => setDraft(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }} />
    <button type="button" className="themed-date-trigger" aria-label={ariaLabel + "，打开日历"} aria-expanded={open} onClick={() => { setMonth(new Date((validDate(draft) || validDate(value) || localDateKey(new Date())) + "T12:00:00")); setOpen((current) => !current); }}><Icon name="calendar" size={15} /></button>
    {open && createPortal(<div className="themed-date-popover" ref={popoverRef} style={position} role="dialog" aria-label={ariaLabel + "日历"} onPointerDown={(event) => event.stopPropagation()}>
      <header><button type="button" aria-label="上一月" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1, 12))}>‹</button><strong>{month.getFullYear()}年{month.getMonth() + 1}月</strong><button type="button" aria-label="下一月" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1, 12))}>›</button></header>
      <div className="themed-date-grid">{"一二三四五六日".split("").map((day) => <span key={day}>{day}</span>)}{days.map((day) => <button type="button" key={localDateKey(day)} className={(day.getMonth() === month.getMonth() ? "" : "outside ") + (localDateKey(day) === value ? "selected" : "")} onClick={() => choose(day)}>{day.getDate()}</button>)}</div>
      <footer><button type="button" onClick={() => choose(new Date())}>今天</button><span>也可直接输入 YYYY-MM-DD</span></footer>
    </div>, document.body)}
  </div>;
}
