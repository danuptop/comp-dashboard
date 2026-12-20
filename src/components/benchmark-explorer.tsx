"use client";

import { useMemo, useState } from "react";
import type { LoadState, ReleaseManifest } from "@/data/release";
import { ARRANGEMENT_LABEL, COHORT_LABEL, COUNTRY_LABEL, METRO_LABEL } from "@/data/markets";
import { benchmark, DEFAULT_FILTER, optionsFor, type BenchmarkFilter, type MarketId } from "@/lib/benchmark";
import { inStatistics, leftOut, releaseAsOf, screenedExamples, screenFacts, SPACEX_COHORT_NOTE, SPACEX_OTHER_COHORT, staleCutoff, type LeftOut, type ScreenedObservation, type ScreenFacts } from "@/lib/screen";
import type { Summary } from "@/lib/stats";
import { fmtDate, fmtInt, fmtRange, fmtUSD } from "@/lib/format";
import { Field, Stat } from "@/components/section";
import { RangeStrip } from "@/components/range-strip";
import { LeftOutBadges, LeftOutNote } from "@/components/left-out";
import { ReleaseAge } from "@/components/release-age";

export function BenchmarkExplorer({ market, observations, state, manifest }: {
  market: MarketId;
  /** The whole release, already screened (src/lib/screen.ts). */
  observations: ScreenedObservation[];
  state: LoadState;
  manifest: ReleaseManifest;
}) {
  const rules = manifest.display_rules;
  const cutoff = useMemo(() => staleCutoff(releaseAsOf(manifest)), [manifest]);
  // Remounted with key={market} by PayUpApp, so the filter resets when the market changes.
  const [filter, setFilter] = useState<BenchmarkFilter>({ ...DEFAULT_FILTER, market });

  const families = useMemo(() => optionsFor(observations, market, "role_family"), [observations, market]);
  const levels = useMemo(() => optionsFor(observations, market, "level"), [observations, market]);
  const cohorts = useMemo(() => optionsFor(observations, market, "cohort"), [observations, market]);
  const arrangements = useMemo(() => optionsFor(observations, market, "work_arrangement"), [observations, market]);
  const metros = useMemo(
    () => optionsFor(observations, market, "metro").filter((m) => !["multiple", "unspecified", "remote_unspecified", "remote_global", "us_unspecified", "north_america"].includes(m.value) && m.n >= 10),
    [observations, market],
  );
  const countries = useMemo(() => optionsFor(observations, market, "country").filter((c) => !["US", "multiple", "unspecified"].includes(c.value) && c.n >= 5), [observations, market]);

  // Percentiles, the display rule and broadening all run on the postings that pass the screens.
  const result = useMemo(() => benchmark(observations, filter, rules, inStatistics), [observations, filter, rules]);
  const shown = result.strict.summary.meets_display_rule ? result.strict : result.broadened;
  const facts = useMemo(() => screenFacts(result.strict.rows), [result]);
  const shownLeftOut = useMemo(() => (shown ? leftOut(shown.rows) : null), [shown]);
  const exampleRows = useMemo(() => screenedExamples(result.strict.rows, 12), [result]);
  const set = (patch: Partial<BenchmarkFilter>) => setFilter((f) => ({ ...f, ...patch }));

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,17rem)_1fr]">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
        <Field label="Role family">
          <select className="select" value={filter.role_family} onChange={(e) => set({ role_family: e.target.value })}>
            <option value="all">All role families</option>
            {families.map((f) => (
              <option key={f.value} value={f.value}>
                {manifest.role_families[f.value] ?? f.value} ({f.n})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Level" hint="Parsed from the title. “Not stated” is the employer’s omission, not mid-level.">
          <select className="select" value={filter.level} onChange={(e) => set({ level: e.target.value })}>
            <option value="all">All levels</option>
            {levels.map((l) => (
              <option key={l.value} value={l.value}>
                {manifest.levels[l.value] ?? l.value} ({l.n})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Geography">
          <select className="select" value={filter.geo} onChange={(e) => set({ geo: e.target.value })}>
            <option value="all">All geographies</option>
            <option value="US">United States (all)</option>
            {metros.map((m) => (
              <option key={m.value} value={`metro:${m.value}`}>
                {METRO_LABEL[m.value] ?? m.value} ({m.n})
              </option>
            ))}
            <option value="remote">Remote or remote-optional</option>
            <option value="non_us">Outside the US</option>
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {COUNTRY_LABEL[c.value] ?? c.value} ({c.n})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Work arrangement">
          <select className="select" value={filter.work_arrangement} onChange={(e) => set({ work_arrangement: e.target.value })}>
            <option value="all">Any arrangement</option>
            {arrangements.map((a) => (
              <option key={a.value} value={a.value}>
                {ARRANGEMENT_LABEL[a.value] ?? a.value} ({a.n})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Company cohort" hint={market === "ai" ? SPACEX_COHORT_NOTE : undefined}>
          <select className="select" value={filter.cohort} onChange={(e) => set({ cohort: e.target.value })} disabled={cohorts.length < 2}>
            <option value="all">All cohorts</option>
            {cohorts.map((c) => (
              <option key={c.value} value={c.value}>
                {COHORT_LABEL[c.value] ?? c.value} ({c.n})
              </option>
            ))}
          </select>
        </Field>
        <Field label="Funding stage" hint="Not in this data. Boards carry no dated funding evidence, so stage is never inferred.">
          <select className="select" disabled value="na">
            <option value="na">Not available</option>
          </select>
        </Field>
      </div>

      <div className="min-w-0">
        {state.status === "loading" ? (
          <p className="text-sm text-muted" role="status">
            Loading the release’s {fmtInt(manifest.counts.observations)} observations (all markets) and verifying the release checksum…
          </p>
        ) : state.status === "error" ? (
          <div className="callout" role="alert">
            <p className="text-fg">Benchmarks withheld.</p>
            <p className="mt-1">{state.message}</p>
          </div>
        ) : (
          <ResultPanel strict={result.strict.summary} facts={facts} shown={shown} shownLeftOut={shownLeftOut} cutoff={cutoff} manifest={manifest} marketLabel={manifest.markets[market].label} exampleRows={exampleRows} />
        )}
      </div>
    </div>
  );
}

function ResultPanel({ strict, facts, shown, shownLeftOut, cutoff, manifest, marketLabel, exampleRows }: {
  /** Statistics for the exact filter, over the postings that pass the screens. */
  strict: Summary;
  /** What the exact filter matched before the screens, and what they left out. */
  facts: ScreenFacts;
  shown: { summary: Summary; relaxed?: string[] } | null;
  shownLeftOut: LeftOut | null;
  cutoff: string | null;
  manifest: ReleaseManifest;
  /** The selected market, named beside its counts so they are not read as the release's totals. */
  marketLabel: string;
  exampleRows: ScreenedObservation[];
}) {
  const rules = manifest.display_rules;
  const s = shown?.summary ?? null;
  const scale: [number, number] = s?.posted_low && s.posted_high ? [s.posted_low.min, s.posted_high.max] : [0, 1];
  const broadened = shown && shown.relaxed && shown.relaxed.length > 0;
  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Stat label="Matched postings" value={fmtInt(strict.postings)} sub={`${marketLabel} market · ${fmtInt(facts.priced)} with a USD annual range`} />
        <Stat label="Distinct employers" value={fmtInt(strict.employers)} sub={`${marketLabel} market · ${fmtInt(facts.priced_employers)} with a USD annual range`} />
        <Stat label="Disclosure" value={strict.disclosure_coverage_pct === null ? "—" : `${strict.disclosure_coverage_pct}%`} sub="postings with a posted range" />
        <Stat
          label="Posted between"
          value={facts.current_window ? <span className="text-[1.05rem]">{fmtDate(facts.current_window.min)} – {fmtDate(facts.current_window.max)}</span> : "—"}
          sub={
            <>
              verified open on {fmtDate(manifest.observation_window.verified_open_on)}
              <ReleaseAge date={manifest.observation_window.verified_open_on} form="ago" before=" (" after=")" />
              {facts.historical.postings ? ` · ${fmtInt(facts.historical.postings)} posted earlier, back to ${fmtDate(facts.historical.oldest)}` : ""}
              {facts.undated_postings ? ` · ${fmtInt(facts.undated_postings)} with no posting date` : ""}
            </>
          }
        />
      </div>

      <LeftOutNote counts={facts.left_out} priced={facts.priced} cutoff={cutoff} subject="the statistics for this filter" />

      {!strict.meets_display_rule ? (
        <div className="callout">
          <p className="text-fg">
            Under the display rule — percentiles need at least {rules.min_postings} postings with pay from {rules.min_employers} employers.
          </p>
          <p className="mt-1">
            This exact filter has {fmtInt(strict.usd_annual_eligible)} posting{strict.usd_annual_eligible === 1 ? "" : "s"} with pay from {fmtInt(strict.eligible_employers)} employer
            {strict.eligible_employers === 1 ? "" : "s"}
            {facts.left_out.total > 0 ? " once the postings above are left out" : ""}.{" "}
            {broadened
              ? `Percentiles below come from a broadened cohort: ${shown!.relaxed!.join(", ")}. The examples stay on your exact filter.`
              : "No broadening reaches the rule; examples below are source-linked postings, not a distribution."}
          </p>
        </div>
      ) : null}

      {s && s.meets_display_rule ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className={`badge ${broadened ? "badge-warn" : "badge-ok"}`}>{broadened ? "Broadened view" : "Exact filter"}</span>
            <span className="text-xs text-subtle">
              {fmtInt(s.usd_annual_eligible)} postings with pay · {fmtInt(s.eligible_employers)} employers
              {shownLeftOut && shownLeftOut.total > 0 ? ` · ${fmtInt(shownLeftOut.total)} left out` : ""} · base salary as posted, USD, annual
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Statistic</th>
                  <th className="right">p25</th>
                  <th className="right">p50</th>
                  <th className="right">p75</th>
                  <th className="right">Range</th>
                  <th className="w-[28%]">Spread (p25–p75, tick = p50)</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Posted lower bound", s.posted_low],
                    ["Posted range midpoint", s.posted_midpoint],
                    ["Posted upper bound", s.posted_high],
                  ] as const
                ).map(([label, band]) => (
                  <tr key={label}>
                    <td className="text-fg">{label}</td>
                    <td className="right num">{fmtUSD(band?.p25, { compact: true })}</td>
                    <td className="right num text-fg">{fmtUSD(band?.p50, { compact: true })}</td>
                    <td className="right num">{fmtUSD(band?.p75, { compact: true })}</td>
                    <td className="right num text-subtle">{band ? fmtRange(band.min, band.max) : "—"}</td>
                    <td>
                      <RangeStrip band={band} scale={scale} label={label} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 grid gap-4 text-sm text-muted sm:grid-cols-3">
            <p>
              <span className="stat-label block">Company-balanced midpoint</span>
              <span className="num text-fg">{fmtUSD(s.company_balanced_midpoint_p50, { compact: true })}</span>
              <span className="block text-xs text-subtle">median of per-company medians vs {fmtUSD(s.posted_midpoint?.p50, { compact: true })} posting-weighted</span>
            </p>
            <p>
              <span className="stat-label block">Largest employer share</span>
              <span className="num text-fg">
                {s.top_employer ? `${s.top_employer.share_pct}%` : "—"}
              </span>
              <span className="block text-xs text-subtle">
                {s.top_employer ? `${s.top_employer.postings} of ${s.usd_annual_eligible} postings with pay` : ""}
                {s.top_employer && s.top_employer.share_pct >= 30 ? " · concentrated" : ""}
              </span>
            </p>
            <p>
              <span className="stat-label block">Employer concentration (HHI)</span>
              <span className="num text-fg">{s.employer_hhi ?? "—"}</span>
              <span className="block text-xs text-subtle">0–10,000; under 1,500 is diffuse</span>
            </p>
          </div>
        </div>
      ) : null}

      <div>
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h3 className="font-display text-xl">Source-linked examples</h3>
          <span className="text-xs text-subtle">
            exact filter · employer diversity prioritised · screened rows last{exampleRows.some((o) => o.left_out.length > 0) ? " · exclusion-labelled rows are not in the statistics" : ""}
          </span>
        </div>
        {exampleRows.length === 0 ? (
          <p className="text-sm text-muted">No postings with a USD annual range match this filter.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Title · level · posted</th>
                  <th>Location</th>
                  <th className="right">Posted range</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {exampleRows.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap text-fg">{o.company}</td>
                    <td className="min-w-[12rem]">
                      {o.title}
                      <span className="block text-xs text-subtle">
                        {manifest.levels[o.level] ?? o.level} · posted {fmtDate(o.observed_at)}
                      </span>
                      <LeftOutBadges reasons={o.left_out} />
                      {o.cohort === SPACEX_OTHER_COHORT ? <span className="block text-xs text-subtle">{COHORT_LABEL[o.cohort]} · outside frontier-lab statistics</span> : null}
                    </td>
                    <td className="max-w-[11rem] truncate text-muted" title={o.location_raw}>{o.location_raw || "—"}</td>
                    <td className="right num whitespace-nowrap">{fmtRange(o.amount_low, o.amount_high)}{o.equity_offered ? <span className="ml-1 text-subtle" title="board flags equity">+eq</span> : null}</td>
                    <td>
                      {o.source_url ? (
                        <a className="link-accent whitespace-nowrap" href={o.source_url} target="_blank" rel="noopener noreferrer">
                          Posting ↗
                        </a>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
