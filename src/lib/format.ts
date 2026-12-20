/** Presentation-layer formatting. Data modules store numbers; nothing parses display strings. */
import type { CompModel } from "@/data/model-types";

export function fmtUSD(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (opts.compact) {
    if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
    if (Math.abs(n) >= 1_000) return `$${Math.round(n / 1_000)}K`;
    return `$${Math.round(n)}`;
  }
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function fmtRange(low: number | null | undefined, high: number | null | undefined, compact = true): string {
  if (low === null || low === undefined || high === null || high === undefined) return "—";
  if (low === high) return fmtUSD(low, { compact });
  return `${fmtUSD(low, { compact })}–${fmtUSD(high, { compact })}`;
}

export function fmtMult(x: number): string {
  return `${x.toFixed(2)}×`;
}

export function fmtPct(x: number | null | undefined, digits = 0): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  return `${x.toFixed(digits)}%`;
}

export function fmtInt(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-US");
}

/** ISO date (YYYY-MM-DD or full timestamp) → "Sep 8, 2026". */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86_400_000;

/** A calendar date as a day count, or null when the text is not a real date (2026-02-31 is not). */
function dayNumber(iso: string | null | undefined): number | null {
  const m = iso ? ISO_DAY.exec(iso) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return Math.round(date.getTime() / MS_PER_DAY);
}

/**
 * Whole calendar days from `iso` to `today` (both YYYY-MM-DD, or a timestamp that starts
 * with one). Null when either cannot be read as a date, or when `iso` is after `today`: the
 * page then shows the date alone instead of an age it cannot stand behind.
 */
export function daysSince(iso: string | null | undefined, today: string | null | undefined): number | null {
  const from = dayNumber(iso);
  const to = dayNumber(today);
  if (from === null || to === null || to < from) return null;
  return to - from;
}

/** "old" reads after a release id ("Release 2026-12-14 · 6 days old"); "ago" after a dated event ("verified open on Dec 14, 2026 (6 days ago)"). */
export type AgeForm = "old" | "ago";

/** A day count from `daysSince` as words, or null when there is none to state. */
export function fmtAge(days: number | null | undefined, form: AgeForm = "old"): string | null {
  if (days === null || days === undefined || !Number.isInteger(days) || days < 0) return null;
  if (days === 0) return form === "old" ? "less than a day old" : "today";
  return `${fmtInt(days)} day${days === 1 ? "" : "s"} ${form}`;
}

/** The calendar date on the reader's own clock, YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A model's version with the date, or dates, that belong to it. A model whose bands were
 * corrected after it was first published says both and labels each, so one version never
 * appears beside two unexplained dates.
 */
export function fmtModelStamp(m: Pick<CompModel, "label" | "version" | "asOf" | "bandsCorrected">): string {
  const head = `${m.label} model ${m.version}`;
  if (!m.bandsCorrected) return `${head} (${fmtDate(m.asOf)})`;
  return `${head} (first published ${fmtDate(m.asOf)} as version ${m.bandsCorrected.firstPublishedAs}; bands last corrected ${fmtDate(m.bandsCorrected.on)})`;
}
