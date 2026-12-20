"use client";

import { useSyncExternalStore } from "react";
import { daysSince, fmtAge, localToday, type AgeForm } from "@/lib/format";

/** Re-read the date when the reader comes back to a tab that was left open. */
function subscribe(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const readerToday = () => localToday();
/** The page is built once and served as static HTML: it has no "today" of its own to print. */
const builtPageToday = () => null;

/** The words that follow a date to say how old it is, or "" when no age can be stated. */
export function ageSuffix(date: string | null | undefined, today: string | null | undefined, form: AgeForm = "old", before = " · ", after = ""): string {
  const age = fmtAge(daysSince(date, today), form);
  return age ? `${before}${age}${after}` : "";
}

/**
 * How old a release date is on the day the page is read, written straight after that date:
 * "Release 2026-12-14 · 6 days old". It is worked out in the reader's browser from their own
 * calendar date, never when the page is built, so it cannot go stale. The built HTML carries
 * the date alone, and so does the page whenever the date cannot be read or lies ahead of the
 * reader's clock.
 */
export function ReleaseAge({ date, form = "old", before = " · ", after = "" }: { date: string | null | undefined; form?: AgeForm; before?: string; after?: string }) {
  const today = useSyncExternalStore(subscribe, readerToday, builtPageToday);
  return <>{ageSuffix(date, today, form, before, after)}</>;
}
