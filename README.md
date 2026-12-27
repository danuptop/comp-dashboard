# Pay Up — compensation intelligence by Up Top Search

Next.js (App Router) + Tailwind v4. Deployed on Vercel at [compdata.uptopsearch.com](https://compdata.uptopsearch.com).

Pay Up shows two kinds of numbers and keeps them apart:

- **Observed** — employer-posted base-salary ranges pulled first-party from company job boards
  by Up Top's frontier monitor and shipped here as a versioned static release
  (`public/data/ai-comp/`). Every observation links to its posting.
- **Modelled** — Up Top's band matrix, multipliers, score tiers, and discount stacks
  (`src/data/crypto-model.ts`, `src/data/ai-model.ts`). Assumptions, labelled as such.

## Develop

```bash
npm ci
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm test           # vitest: data-contract, statistics-mirror, screens, benchmark, package, model, page-render, brand tests
npm run build
```

## Data release

The release is produced by `scripts/frontier_public_export.py` in the `uptop-crons` repository
(read-only over the monitor's SQLite store, deterministic, fail-closed). It writes
`public/data/ai-comp/<release_id>/{observations,summaries,manifest}.json`, then
`latest.json` and `latest-manifest.json` — the last two only after the release verified.
`src/data/release.ts` imports `latest-manifest.json` at build time and fetches
`observations.json` at runtime, verifying its SHA-256 against the manifest before any
statistic is rendered.

**Every Monday before 8 AM ET it publishes itself.** The EC2 job `payup-release-publish` in
`uptop-crons` (runbook: `docs/payup-release-publish.md` there) exports the morning's collection,
pushes it to a `data-release/<date>` branch, waits for "Dashboard checks" to pass on that exact
commit, then moves `main` to it and confirms the live page. Any refusal leaves the site on the last
release. Tests therefore must not pin a week's counts: derive them from the release.

By hand (Mac, store copied read-only from EC2):

```bash
ssh ec2 'cat /data/uptop/crons/state/frontier-labs-monitor/frontier_comp.sqlite' > /tmp/frontier_comp.sqlite
python3 ~/uptop-crons/scripts/frontier_public_export.py --db /tmp/frontier_comp.sqlite --out public/data/ai-comp
npm test && npm run build
```

Refresh cadence: the monitor collects on Mondays at 06:33 ET (EC2
`uptop-cron-frontier-labs-monitor.timer`) and the release job runs at 06:49 and again at 07:19. The live
release can be older than the store when a run refused: check `release_id` in `latest.json`.

The exporter exits 75 and writes nothing when the latest monitor batch is not complete, and
exits 1 and writes nothing when any quality check fails, so a broken collection leaves the
site on the last valid release. Company → market membership is a reviewed decision in
`uptop-crons/config/frontier_company_cohorts.json`; unknown or low-confidence companies are
excluded from every market.

Private recruiting evidence (calls, budgets, candidate expectations, offers) has no path into
this repository.

## What the page leaves out of the statistics

The release marks a posting `usd_annual_eligible` when its range is USD, annual and full-time.
The page asks more of a posting before it enters a percentile, median, share or concentration
figure. `src/lib/screen.ts` tags three kinds and leaves them out; the thresholds are constants
at the top of that file and are printed, with the counts for each view, on the page itself.

| Screen | Rule |
|---|---|
| Older than 12 months | first published more than 12 months before the release's `verified_open_on` date |
| Blanket range | one employer puts the identical range on 10 or more postings, and its top is at least 3 times its bottom |
| Single figure | the lower and upper bound are the same number |

Nothing is removed. A screened posting still counts as a posting and toward disclosure, and
still appears in the example tables, labelled. The released files are not edited, and
`summarize` / `companyRows` still reproduce the exporter's `summaries.json` exactly when
called without a screen (`stats.contract.test.ts`), so the page's figures differ from
`summaries.json` on purpose. `screen.test.ts` covers the rules, `screen.contract.test.ts`
holds them against the shipped release, and `src/components/__tests__/render.test.ts` checks
what a visitor reads.

SpaceX's company-wide frontier-lab classification is corrected on the page before filtering:
only `research_scientist`, `research_engineer`, `ai_infrastructure_engineer` and
`applied_ai_engineer` remain in that cohort. Its other roles keep their market membership
and are labelled **SpaceX — other roles**. No released data is changed. The company view
combines both groups and labels the company as mixed; its median is not a frontier-lab median.
On release 2026-12-14, this leaves 1,188 screened frontier-lab postings from five employers
(display rule: 20 postings / five employers), with median midpoint $310,000 instead of
$294,000. Overall AI statistics are unchanged.

Market medians in the company view and posted FDE medians in the calculator obey the same
display rule as the benchmark view. Individual company medians use the chosen minimum
posting count. Geography menu counts include every matching multi-metro posting; an
unspecified or mixed-country posting does not establish a location outside the US.

These rules belong in the exporter, next to its other eligibility checks, so the release's
own summaries and this page agree. Once `frontier_public_export.py` applies them, the screens
here find nothing more to leave out: read the counts from the release's exclusion reasons
instead and delete `src/lib/screen.ts`.

## Model bands

`src/data/ai-model.ts` is copied from `uptop-crons/config/ai-comp-knowledge.json`. Two Applied
AI engineer bands differ from that file on purpose; the reason is in the file's header, and
the source needs the same correction before the row is copied again. `bandMatrixIssues` in
`src/lib/model.ts` fails `npm test` on a band with no width, a midpoint outside or on the
edge of its range, or a level that pays less than the one below it.

A model has one version and, when its bands were corrected after it was first published, two
dates. `asOf` stays the first-published date; the correction goes in `bandsCorrected` with a
new `version` (`src/data/model-types.ts`), and the page prints both dates, each labelled.

## Tokens that have not launched

A token that has not launched yet is never priced, at any discount (Dan, 2026-12-26). The crypto
discount stack holds the vesting and liquidity haircuts for a launched token only. In the package
comparison the token status starts at "Not launched yet, or not sure": the token lines then read
"Not priced", and each total that would carry the token is marked "+ tokens". Do not add a
pre-launch discount back: a haircut would still put a value on the token.

## Release age and totals

The release's age ("Release 2026-12-14 · 6 days old") is worked out in the reader's browser
from their own calendar date (`src/components/release-age.tsx`), never at build: the built
HTML carries the date alone, so the stamp cannot go stale. A date that cannot be read, or
one ahead of the reader's clock, is shown alone.

The headline counts are totals across every market and say so. A market's own counts are
labelled with that market and shown against the total ("AI market only: 150 of 158
companies"); Method lists the counts by market.

## Brand

Up Top pages carry an ALL CAPS title, ALL CAPS headings and the purple stairs favicon. The
title is written once in normal case and upper-cased in `src/data/site.ts`; headings are
upper-cased by one rule in `src/app/globals.css`, so their source text stays readable; the
icon is `src/app/icon.png`. Brand assets and their provenance: `public/BRAND-ASSETS.md`.
