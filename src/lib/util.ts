export function slugify(s: string, max = 48): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max) || "item"
  );
}

export function randomSlug(len = 6): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** SQLite UTC 'YYYY-MM-DD HH:MM:SS' -> Date */
export function fromSql(ts: string | null | undefined): Date | null {
  if (!ts) return null;
  return new Date(ts.replace(" ", "T") + "Z");
}

export function fmtDateTime(ts: string | null | undefined): string {
  const d = fromSql(ts);
  if (!d) return "—";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtNumber(n: number): string {
  return new Intl.NumberFormat().format(n);
}

export function pct(part: number, whole: number): string {
  if (!whole) return "—";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

export function str(v: FormDataEntryValue | null | undefined): string {
  return typeof v === "string" ? v.trim() : "";
}

export function int(v: FormDataEntryValue | null | undefined, fallback = 0): number {
  const n = parseInt(str(v), 10);
  return Number.isFinite(n) ? n : fallback;
}
