/**
 * Screens applied on this page, on top of the release, before any band statistic is shown.
 *
 * The release marks a posting `usd_annual_eligible` when its range is USD, annual and
 * full-time. That is necessary but not enough for a posting to say something about current
 * pay for a role. Three kinds of eligible posting are kept out of every percentile, median,
 * share and concentration figure here:
 *
 *   stale_posting   first published more than STALE_AFTER_MONTHS before the release's
 *                   verified-open date. Still open, but the range may date from an older market.
 *   blanket_range   one employer putting the identical range on BLANKET_MIN_POSTINGS or more
 *                   postings, with the top at least BLANKET_MIN_SPREAD times the bottom. That
 *                   is a company-wide statement, not a range for the role.
 *   single_figure   the lower and upper bound are the same number, so there is no range.
 *
 * Nothing is removed. A screened posting still counts as a posting, still counts toward
 * disclosure, and still appears in the example tables — labelled. The released files are
 * untouched. SpaceX's non-AI roles also receive a separate page cohort, so they remain in
 * the market without entering frontier-lab statistics. `summarize` in stats.ts still
 * reproduces the exporter's summaries.json on the original release without a screen;
 * these rules belong in the exporter and can be retired here once
 * it applies them (see README).
 */
import type { Observation } from "@/data/release";
import { examples } from "@/lib/benchmark";
import { summarize, type DisplayRules, type Summary } from "@/lib/stats";

/** A posting older than this, measured back from the release's verified-open date, is historical. */
export const STALE_AFTER_MONTHS = 12;
/** An employer must repeat one identical range on at least this many postings with pay… */
export const BLANKET_MIN_POSTINGS = 10;
/** …and the top of that range must be at least this many times the bottom. In the 2026-12-14 release half of all posted ranges were under 1.34× and 98% were under 2.7×. */
export const BLANKET_MIN_SPREAD = 3;

/** Page cohort correction, independent of the immutable release's company classification. */
export const SPACEX_OTHER_COHORT = "spacex_other_roles";
export const SPACEX_AI_FAMILIES = ["research_scientist", "research_engineer", "ai_infrastructure_engineer", "applied_ai_engineer"] as const;
export const SPACEX_COHORT_NOTE = "SpaceX contributes only research scientist, research engineer, AI infrastructure / GPU / inference engineer, and applied AI / ML engineer roles to frontier-lab statistics. Its other roles remain in the overall AI market, labelled SpaceX — other roles.";

export function pageCohort(o: Observation): string {
  return o.company_id === "greenhouse_program:spacex" && o.cohort === "frontier_lab" && !SPACEX_AI_FAMILIES.some((f) => f === o.role_family)
    ? SPACEX_OTHER_COHORT : o.cohort;
}

export type ScreenReason = "stale_posting" | "blanket_range" | "single_figure";

export interface ScreenedObservation extends Observation {
  /** Posted before the stale cutoff. Set on every posting, with or without a range. */
  historical: boolean;
  /** Why a posting with a USD annual range is kept out of the statistics. Empty when it is used, and on postings the release already excludes. */
  left_out: ScreenReason[];
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * The release date the age screen counts back from: the day every posting was verified
 * open. A release id is that same batch date, so it stands in if the field is ever missing.
 */
export function releaseAsOf(m: { observation_window: { verified_open_on: string | null }; release_id: string }): string | null {
  for (const candidate of [m.observation_window.verified_open_on, m.release_id]) {
    if (candidate && ISO_DATE.test(candidate)) return candidate.slice(0, 10);
  }
  return null;
}

/**
 * The date `months` calendar months before `asOf` (YYYY-MM-DD), or null when there is no
 * usable date. A posting dated before it is historical; one dated on it is not.
 */
export function staleCutoff(asOf: string | null | undefined, months: number = STALE_AFTER_MONTHS): string | null {
  const m = asOf ? ISO_DATE.exec(asOf) : null;
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const index = year * 12 + (month - 1) - months;
  const y = Math.floor(index / 12);
  const mo = index - y * 12; // 0–11
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `${pad(y, 4)}-${pad(mo + 1, 2)}-${pad(Math.min(day, lastDay), 2)}`;
}

const rangeKey = (o: Observation) => `${o.company_id}\u0000${o.amount_low}\u0000${o.amount_high}`;

/**
 * Employer + range pairs that count as a blanket range, with how many postings carry each.
 * Counted across the whole release, never inside a filter: a range one employer puts on 76
 * postings is still a blanket range when a filter happens to match three of them.
 */
export function blanketRanges(all: Observation[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const o of all) {
    if (!o.usd_annual_eligible) continue;
    const low = o.amount_low as number;
    const high = o.amount_high as number;
    if (!(low > 0) || high < BLANKET_MIN_SPREAD * low) continue;
    const key = rangeKey(o);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, n] of counts) if (n < BLANKET_MIN_POSTINGS) counts.delete(key);
  return counts;
}

/**
 * Tag every posting in the release. Pass the WHOLE release, not a filtered slice — the
 * blanket-range rule needs each employer's full set of postings.
 */
export function screenObservations(all: Observation[], asOf: string | null): ScreenedObservation[] {
  const cutoff = staleCutoff(asOf);
  const blanket = blanketRanges(all);
  return all.map((o) => {
    const historical = cutoff !== null && !!o.observed_at && o.observed_at.slice(0, 10) < cutoff;
    const left_out: ScreenReason[] = [];
    if (o.usd_annual_eligible) {
      if (historical) left_out.push("stale_posting");
      if (blanket.has(rangeKey(o))) left_out.push("blanket_range");
      if (o.amount_low === o.amount_high) left_out.push("single_figure");
    }
    return { ...o, cohort: pageCohort(o), historical, left_out };
  });
}

/** The rule every statistic on the page uses: eligible in the release and not screened out here. */
export const inStatistics = (o: ScreenedObservation): boolean => o.usd_annual_eligible && o.left_out.length === 0;

export interface LeftOut {
  /** Distinct postings left out. A posting under two rules is counted once here and once in each rule's own count. */
  total: number;
  stale_posting: number;
  blanket_range: number;
  single_figure: number;
}

export function leftOut(rows: ScreenedObservation[]): LeftOut {
  const out: LeftOut = { total: 0, stale_posting: 0, blanket_range: 0, single_figure: 0 };
  for (const o of rows) {
    if (o.left_out.length === 0) continue;
    out.total += 1;
    for (const reason of o.left_out) out[reason] += 1;
  }
  return out;
}

export interface ScreenFacts {
  /** Postings with a USD annual range, before the screens — the release's own eligibility. */
  priced: number;
  priced_employers: number;
  left_out: LeftOut;
  /** Postings dated before the cutoff, with or without a range. */
  historical: { postings: number; oldest: string | null };
  /** First and last posting date among the postings that are not historical. */
  current_window: { min: string; max: string } | null;
  undated_postings: number;
}

/** What the screens did to a set of postings: how many had pay, how many were left out and why, and how far back the historical ones go. */
export function screenFacts(rows: ScreenedObservation[]): ScreenFacts {
  const priced = rows.filter((o) => o.usd_annual_eligible);
  const oldDates = rows.filter((o) => o.historical).map((o) => o.observed_at as string).sort();
  const current = rows.filter((o) => !o.historical && !!o.observed_at).map((o) => o.observed_at as string).sort();
  return {
    priced: priced.length,
    priced_employers: new Set(priced.map((o) => o.company_id)).size,
    left_out: leftOut(rows),
    historical: { postings: oldDates.length, oldest: oldDates.length ? oldDates[0] : null },
    current_window: current.length ? { min: current[0], max: current[current.length - 1] } : null,
    undated_postings: rows.filter((o) => !o.observed_at).length,
  };
}

export interface ScreenedView extends ScreenFacts {
  /** Band statistics over the postings that pass the screens. Its counts of all postings, employers and disclosure are unchanged by them. */
  summary: Summary;
}

/** Everything a view states about a set of postings: the screened statistics, and what the screens left out of them. */
export function describeView(rows: ScreenedObservation[], rules: DisplayRules): ScreenedView {
  return { summary: summarize(rows, rules, inStatistics), ...screenFacts(rows) };
}

/**
 * The posted forward-deployed-engineer base ranges the calculator quotes beside the survey's
 * total-compensation figure: AI market, screened like every other statistic on the page.
 */
export function postedFdeSummary(rows: ScreenedObservation[], rules: DisplayRules): Summary | null {
  const fde = rows.filter((o) => o.markets.includes("ai") && o.role_family === "forward_deployed_engineer");
  return fde.length ? summarize(fde, rules, inStatistics) : null;
}

/**
 * Example postings for a view: the ones in the statistics first; then, only if there is
 * room, the ones left out, so a narrow filter still shows them — with their label.
 */
export function screenedExamples(rows: ScreenedObservation[], limit = 12): ScreenedObservation[] {
  const used = examples(rows, limit, inStatistics);
  if (used.length >= limit) return used;
  return [...used, ...examples(rows, limit - used.length, (o) => o.left_out.length > 0)];
}
