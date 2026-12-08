"use client";
import { useEffect, useState } from "react";

/** Copies text to the clipboard and briefly confirms. */
export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt("Copy this text:", text);
        }
      }}
    >
      {done ? "Copied" : "Copy text"}
    </button>
  );
}

function toLocalInput(utc: string | null): string {
  if (!utc) return "";
  const d = new Date(utc.replace(" ", "T") + "Z");
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * datetime-local input in the browser's time zone, plus a hidden field with the
 * browser's UTC offset so the server can store the time in UTC.
 */
export function ScheduleInput({ name, utcValue, className }: { name: string; utcValue: string | null; className?: string }) {
  const [value, setValue] = useState("");
  const [offset, setOffset] = useState("0");
  useEffect(() => {
    // Browser-only values (local time zone) are read after mount to avoid a hydration mismatch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(toLocalInput(utcValue));
    setOffset(String(new Date().getTimezoneOffset()));
  }, [utcValue]);
  return (
    <>
      <input type="datetime-local" name={name} value={value} onChange={(e) => setValue(e.target.value)} className={className} />
      <input type="hidden" name={`${name}_tz`} value={offset} />
    </>
  );
}

/** Shows a UTC SQLite timestamp in the viewer's local time. */
export function LocalTime({ utc }: { utc: string | null }) {
  const [text, setText] = useState(utc ? utc.slice(0, 16) + " UTC" : "—");
  useEffect(() => {
    if (!utc) return;
    const d = new Date(utc.replace(" ", "T") + "Z");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!Number.isNaN(d.getTime())) setText(d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }));
  }, [utc]);
  return <span suppressHydrationWarning>{text}</span>;
}
