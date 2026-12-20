/**
 * What a visitor reads. Each section is rendered to static HTML from the shipped release and
 * checked for the numbers and the wording the screens in src/lib/screen.ts promise: the
 * statistics leave the screened postings out, and the page says how many and why.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BenchmarkExplorer } from "@/components/benchmark-explorer";
import { Calculator } from "@/components/calculator";
import { CompanyComparison, CompanyPostings } from "@/components/company-comparison";
import { LeftOutBadges } from "@/components/left-out";
import { Methodology } from "@/components/methodology";
import { MarketSelector } from "@/components/market-selector";
import { PackageComparison } from "@/components/package-comparison";
import Home from "@/app/page";
import { AI_MODEL } from "@/data/ai-model";
import { CRYPTO_MODEL } from "@/data/crypto-model";
import { SENIORITY_ORDER } from "@/data/model-types";
import { hydrate, MANIFEST, RELEASE_ID, type ColumnarPayload, type LoadState, type Observation } from "@/data/release";
import { applyFilter, companyRows, DEFAULT_FILTER, type MarketId } from "@/lib/benchmark";
import { fmtDate, fmtInt, fmtRange, fmtUSD } from "@/lib/format";
import { describeView, inStatistics, postedFdeSummary, releaseAsOf, screenObservations, SPACEX_COHORT_NOTE, SPACEX_OTHER_COHORT, staleCutoff } from "@/lib/screen";
import { summarize } from "@/lib/stats";

const REL = join(__dirname, "..", "..", "..", "public", "data", "ai-comp", RELEASE_ID);
const observations = hydrate(JSON.parse(readFileSync(join(REL, "observations.json"), "utf8")) as ColumnarPayload);
const asOf = releaseAsOf(MANIFEST);
const cutoff = staleCutoff(asOf) as string;
const screened = screenObservations(observations, asOf);
const ready: LoadState = { status: "ready", observations };
const rules = MANIFEST.display_rules;

/** Rendered HTML as the text a visitor reads: tags dropped, entities decoded, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ");
}
const K = (n: number | null | undefined) => fmtUSD(n, { compact: true });
/** How many "not counted" labels a rendered table carries. */
const labels = (html: string) => html.split('title="Shown, but not counted in the statistics"').length - 1;

describe("benchmarks section", () => {
  const ai = applyFilter(screened, { ...DEFAULT_FILTER, market: "ai" });
  const view = describeView(ai, rules);
  const page = text(renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })));

  it("shows percentiles computed without the screened postings", () => {
    const s = view.summary;
    expect(s.meets_display_rule).toBe(true);
    expect(page).toContain(`${fmtInt(s.usd_annual_eligible)} postings with pay · ${fmtInt(s.eligible_employers)} employers · ${fmtInt(view.left_out.total)} left out · base salary as posted, USD, annual`);
    for (const band of [s.posted_low, s.posted_midpoint, s.posted_high]) {
      expect(page).toContain(`${K(band?.p25)} ${K(band?.p50)} ${K(band?.p75)} ${K(band?.min)}–${K(band?.max)}`);
    }
    expect(page).toContain(`Company-balanced midpoint ${K(s.company_balanced_midpoint_p50)} median of per-company medians vs ${K(s.posted_midpoint?.p50)} posting-weighted`);
    expect(page).toContain(`${s.top_employer?.postings} of ${s.usd_annual_eligible} postings with pay`);
  });

  it("still counts every matched posting and every posting with a range", () => {
    expect(page).toContain(`Matched postings ${fmtInt(view.summary.postings)} ${fmtInt(view.priced)} with a USD annual range`);
    expect(page).toContain(`Distinct employers ${fmtInt(view.summary.employers)} ${fmtInt(view.priced_employers)} with a USD annual range`);
    expect(view.priced).toBe(MANIFEST.markets.ai.usd_annual_eligible);
    expect(view.summary.postings).toBe(MANIFEST.markets.ai.open_postings);
  });

  it("says how many postings were left out and why", () => {
    const c = view.left_out;
    expect(c.total).toBeGreaterThan(0);
    expect(page).toContain(`Left out of the statistics for this filter: ${fmtInt(c.total)} of ${fmtInt(view.priced)} postings with a USD annual range — `);
    if (c.stale_posting) expect(page).toContain(`${fmtInt(c.stale_posting)} posted before ${fmtDate(cutoff)} (older than 12 months)`);
    if (c.blanket_range) expect(page).toContain(`${fmtInt(c.blanket_range)} on an employer’s blanket range`);
    if (c.single_figure) expect(page).toContain(`${fmtInt(c.single_figure)} posting a single figure, not a range`);
    expect(page).toContain("They still count as postings and stay source-linked. Rules under Method .");
  });

  it("dates the current postings and shows the older ones as earlier, not as the start of the window", () => {
    const w = view.current_window!;
    expect(w.min >= cutoff).toBe(true);
    expect(page).toContain(`Posted between ${fmtDate(w.min)} – ${fmtDate(w.max)} verified open on ${fmtDate(MANIFEST.observation_window.verified_open_on)}`);
    if (view.historical.postings) expect(page).toContain(`· ${fmtInt(view.historical.postings)} posted earlier, back to ${fmtDate(view.historical.oldest)}`);
  });

  it("labels a left-out posting when it appears among the examples, and never counts it", () => {
    const row = (i: number, p: Partial<Observation>): Observation => ({ ...observations.find((o) => o.usd_annual_eligible && o.markets.includes("ai"))!, id: `t${i}`, company_id: `ashby:t${i}`, company: `Test ${i}`, observed_at: asOf, ...p });
    const few = screenObservations(
      [row(1, { amount_low: 200_000, amount_high: 300_000 }), row(2, { amount_low: 50_000, amount_high: 50_000 }), row(3, { amount_low: 210_000, amount_high: 310_000, observed_at: "2016-02-08" })],
      asOf,
    );
    const html = renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: few, state: { status: "ready", observations: few }, manifest: MANIFEST }));
    const small = text(html);
    expect(small).toContain("Left out of the statistics for this filter: 2 of 3 postings with a USD annual range");
    expect(small).toContain("This exact filter has 1 posting with pay from 1 employer once the postings above are left out.");
    expect(small).toContain("exclusion-labelled rows are not in the statistics");
    expect(small).toContain(`1 posted earlier, back to ${fmtDate("2016-02-08")}`);
    // The posting in the statistics comes first and carries no label; the two left out each carry one, on their own row.
    expect(labels(html)).toBe(2);
    const rowsHtml = html.slice(html.indexOf("Source-linked examples")).split("<tr").slice(2);
    expect(rowsHtml.map((r) => [text(r).includes("Test 1"), text(r).includes("Test 2"), text(r).includes("Test 3"), labels(r)])).toEqual([
      [true, false, false, 0],
      [false, true, false, 1],
      [false, false, true, 1],
    ]);
    expect(text(rowsHtml[1])).toContain("posted " + fmtDate(asOf) + " single figure");
    expect(text(rowsHtml[2])).toContain("posted " + fmtDate("2016-02-08") + " older than 12 months");
  });
  it("carries no label when every example is in the statistics", () => {
    expect(labels(renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })))).toBe(0);
    expect(page).not.toContain("exclusion-labelled rows are not in the statistics");
  });

  it.runIf(RELEASE_ID === "2026-12-14")("2026-12-14: the AI market reads 4,991 postings in the percentiles and 515 left out", () => {
    expect(page).toContain("4,991 postings with pay · 109 employers · 515 left out");
    expect(page).toContain("Left out of the statistics for this filter: 515 of 5,506 postings with a USD annual range — 364 posted before Dec 14, 2025 (older than 12 months) · 87 on an employer’s blanket range · 80 posting a single figure, not a range. A posting can fall under more than one.");
    expect(page).toContain("Posted between Dec 15, 2025 – Dec 14, 2026 verified open on Dec 14, 2026 · 640 posted earlier, back to Feb 8, 2016");
    expect(page).toContain("Posted range midpoint $189K $234K $290K $50K–$975K");
    expect(page).not.toContain("Feb 8, 2016 – Dec 14, 2026");
  });
});

describe("companies section", () => {
  const ai = applyFilter(screened, { ...DEFAULT_FILTER, market: "ai" });
  const view = describeView(ai, rules);
  const page = text(renderToStaticMarkup(createElement(CompanyComparison, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })));

  it("compares midpoints over the screened postings and says what was left out", () => {
    expect(page).toContain(`Posting-weighted midpoint ${K(view.summary.posted_midpoint?.p50)} vs company-balanced ${K(view.summary.company_balanced_midpoint_p50)}`);
    expect(page).toContain(`Left out of these medians and shares: ${fmtInt(view.left_out.total)} of ${fmtInt(view.priced)} postings with a USD annual range`);
  });
  it("shows, per company, the postings used over its open postings and how many were left out", () => {
    const perCompany = new Map<string, number>();
    for (const o of ai) if (o.left_out.length) perCompany.set(o.company_id, (perCompany.get(o.company_id) ?? 0) + 1);
    // The table opens on the 20 companies with the most postings in the statistics.
    const shown = companyRows(ai, inStatistics).filter((c) => c.usd_annual_eligible >= 3).slice(0, 20);
    expect(shown.some((c) => perCompany.has(c.company_id))).toBe(true);
    for (const c of shown) {
      const n = perCompany.get(c.company_id);
      const cell = `${fmtInt(c.usd_annual_eligible)} / ${fmtInt(c.open_postings)}${n ? ` ${fmtInt(n)} left out` : ""} ${c.share_of_market_eligible_pct}% ${K(c.posted_low_p50)} ${K(c.posted_midpoint_p50)} ${K(c.posted_high_p50)}`;
      expect(page).toContain(cell);
    }
  });
  it("lists an employer's highest ranges with a label on each one the statistics leave out", () => {
    const blanket = ai.find((o) => o.left_out.includes("blanket_range"));
    const used = ai.find(inStatistics)!;
    const rows = [used, ...(blanket ? [blanket] : []), ...ai.filter((o) => o.left_out.length === 2).slice(0, 1)];
    const html = renderToStaticMarkup(createElement(CompanyPostings, { rows, levels: MANIFEST.levels }));
    expect(text(html)).toContain(`${used.company} — highest posted ranges in this view`);
    expect(labels(html)).toBe(rows.reduce((n, o) => n + o.left_out.length, 0));
    expect(renderToStaticMarkup(createElement(LeftOutBadges, { reasons: [] }))).toBe("");
    expect(text(renderToStaticMarkup(createElement(LeftOutBadges, { reasons: ["stale_posting", "blanket_range", "single_figure"] }))).trim()).toBe("older than 12 months blanket range single figure");
  });
  it.runIf(RELEASE_ID === "2026-12-14")("2026-12-14: a company-balanced midpoint of $218K, not the unscreened $224K", () => {
    expect(K(summarize(ai, rules).company_balanced_midpoint_p50)).toBe("$224K");
    expect(page).toContain("Posting-weighted midpoint $234K vs company-balanced $218K");
  });
});

describe("calculator section", () => {
  const fde = screened.filter((o) => o.markets.includes("ai") && o.role_family === "forward_deployed_engineer");
  const fdePosted = postedFdeSummary(screened, rules)!;
  const page = text(renderToStaticMarkup(createElement(Calculator, { market: "ai", fdePosted })));

  it("shows the corrected Applied AI engineer bands", () => {
    expect(page).toContain("Applied AI engineer base salary $165K $150K–$180K $203K $180K–$225K $240K $225K–$255K $290K $260K–$320K $340K $300K–$380K");
  });
  it("quotes the posted FDE base ranges after the exclusions, and says so", () => {
    expect(fdePosted).toEqual(summarize(fde, rules, inStatistics));
    expect(fde.filter(inStatistics).length).toBe(fdePosted.usd_annual_eligible);
    expect(page).toContain(
      `Employer-posted FDE base ranges in this release, after the exclusions under Method: ${fdePosted.usd_annual_eligible} postings from ${fdePosted.eligible_employers} employers, ` +
        `median posted low ${K(fdePosted.posted_low?.p50)} , median posted high ${K(fdePosted.posted_high?.p50)} , median midpoint ${K(fdePosted.posted_midpoint?.p50)} .`,
    );
  });
  it.runIf(RELEASE_ID === "2026-12-14")("2026-12-14: 93 FDE postings from 36 employers, where the unscreened release has 104 from 39", () => {
    expect([summarize(fde, rules).usd_annual_eligible, summarize(fde, rules).eligible_employers]).toEqual([104, 39]);
    expect(page).toContain("after the exclusions under Method: 93 postings from 36 employers, median posted low $185K , median posted high $300K , median midpoint $243K .");
  });
});

describe("method section", () => {
  const page = text(renderToStaticMarkup(createElement(Methodology, { manifest: MANIFEST })));

  it("spells out the three rules with the thresholds the code uses", () => {
    expect(page).toContain("Left out of the statistics");
    expect(page).toContain(`Older than 12 months: postings first published before ${fmtDate(cutoff)}, 12 months before the verified-open date.`);
    expect(page).toContain("Blanket ranges: one employer putting the identical range on 10 or more postings, where the top of the range is at least 3 times the bottom.");
    expect(page).toContain("Single figures: postings whose lower and upper bound are the same number.");
    expect(page).toContain("They still count as postings, still count toward disclosure, and stay source-linked in the example tables, where they are labelled.");
  });
  it("still lists the release's own quality checks word for word", () => {
    for (const c of MANIFEST.quality_checks) expect(page).toContain(c.detail);
  });
});

describe("independent final audit", () => {
  it("labels SpaceX's other roles in both example tables and documents the corrected cohort", () => {
    const other = screened.filter((o) => o.cohort === SPACEX_OTHER_COHORT && inStatistics(o)).slice(0, 2);
    expect(other).toHaveLength(2);
    for (const component of [
      createElement(BenchmarkExplorer, { market: "ai", observations: other, state: ready, manifest: MANIFEST }),
      createElement(CompanyPostings, { rows: other, levels: MANIFEST.levels }),
    ]) expect(text(renderToStaticMarkup(component))).toContain("SpaceX — other roles · outside frontier-lab statistics");
    for (const component of [
      createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(CompanyComparison, { market: "ai", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(Methodology, { manifest: MANIFEST }),
    ]) expect(text(renderToStaticMarkup(component))).toContain(SPACEX_COHORT_NOTE);
  });

  it("withholds the crypto market median in both observed views (41 postings, only four employers)", () => {
    for (const component of [
      createElement(BenchmarkExplorer, { market: "crypto", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(CompanyComparison, { market: "crypto", observations: screened, state: ready, manifest: MANIFEST }),
    ]) {
      const page = text(renderToStaticMarkup(component));
      expect(page).not.toContain("Posting-weighted midpoint");
      expect(page).not.toContain("Posted range midpoint");
      expect(page).toContain("41 postings with pay from 4 employers");
    }
  });

  it("withholds FDE medians if a future release drops below the display rule", () => {
    const thin = postedFdeSummary(screened.filter((o) => o.company_id === screened.find((o) => o.role_family === "forward_deployed_engineer" && inStatistics(o))!.company_id), rules)!;
    expect(thin.meets_display_rule).toBe(false);
    const page = text(renderToStaticMarkup(createElement(Calculator, { market: "ai", fdePosted: thin })));
    expect(page).toContain("Employer-posted FDE base medians withheld");
    expect(page).not.toContain("median posted low");
  });

  it.each(["ai", "crypto", "ai_crypto"] as MarketId[])("every displayed model band matches its data in %s", (market) => {
    const model = market === "ai" ? AI_MODEL : CRYPTO_MODEL;
    const html = renderToStaticMarkup(createElement(Calculator, { market, fdePosted: null }));
    const page = text(html);
    expect(page).toContain(`Band matrix — ${model.label} model ${model.version}`);
    for (const category of model.categories) {
      const row = html.split("<tr").slice(1).find((r) => text(r).includes(category.label))!;
      expect(row).toBeDefined();
      const bands = SENIORITY_ORDER.map((s) => `${K(category.bands[s].mid)} ${fmtRange(category.bands[s].min, category.bands[s].max)}`).join(" ");
      expect(text(row)).toContain(bands);
    }
    expect(page).toContain(market === "ai" ? "ownership" : "of token supply");
    expect(page).toContain(market === "ai" ? "45.5%" : "14.6%");
    expect(page).toContain(market === "ai" ? "$223,250" : market === "crypto" ? "$195,300" : "$204,600");
  });

  it("keeps headline, Method and market counts reconciled to the release, and distinguishes the two dates", () => {
    const page = text(renderToStaticMarkup(createElement(Home)));
    expect(page).toContain(`Postings in market ${fmtInt(observations.length)}`);
    expect(page).toContain(`Postings from ${fmtInt(MANIFEST.counts.market_companies)} companies’ own job boards, including pay ranges where disclosed`);
    expect(page).toContain(`Companies ${fmtInt(new Set(observations.map((o) => o.company_id)).size)}`);
    expect(page).toContain(`USD annual ranges · before screens ${fmtInt(observations.filter((o) => o.usd_annual_eligible).length)}`);
    expect(page).toContain(`Release ${RELEASE_ID} Generated ${fmtDate(MANIFEST.generated_at)}`);
    expect(page).toContain(`Verified open on ${fmtDate(MANIFEST.observation_window.verified_open_on)}`);
    expect(page).toContain("monthly, hourly or unspecified-period ranges (18)");
    for (const market of ["ai", "crypto", "ai_crypto"] as MarketId[]) {
      const rows = applyFilter(screened, { ...DEFAULT_FILTER, market });
      const selector = text(renderToStaticMarkup(createElement(MarketSelector, { market, onChange: () => {}, manifest: MANIFEST })));
      expect(selector).toContain(`${fmtInt(new Set(rows.map((o) => o.company_id)).size)} companies · ${fmtInt(rows.length)} postings verified open in this release · ${fmtInt(rows.filter((o) => o.usd_annual_eligible).length)} with a USD annual range before screens`);
    }
    const benchmark = text(renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })));
    expect(benchmark).toContain("138 with no posting date");
    expect(benchmark).not.toContain("at most two per employer");
  });

  it.each(["ai", "crypto"] as MarketId[])("package totals and retained shares agree with the calculator in %s", (market) => {
    const page = text(renderToStaticMarkup(createElement(PackageComparison, { market })));
    expect(page).toContain("45.5% retained");
    expect(page).toContain("$380,500");
    if (market === "ai") {
      expect(page).toContain("$405,000");
      expect(page).toContain("$380,000");
      expect(page).toContain("$298,250");
    } else {
      expect(page).toContain("14.6% retained");
      expect(page).toContain("$273,750");
      expect(page).toContain("$248,750");
      expect(page).toContain("$232,742");
    }
    expect(page).toContain("$326,000");
  });
});
