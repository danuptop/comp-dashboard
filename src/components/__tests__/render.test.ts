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
import { ageSuffix, ReleaseAge } from "@/components/release-age";
import Home from "@/app/page";
import { AI_MODEL } from "@/data/ai-model";
import { CRYPTO_MODEL } from "@/data/crypto-model";
import { SENIORITY_ORDER } from "@/data/model-types";
import { hydrate, MANIFEST, RELEASE_ID, type ColumnarPayload, type LoadState, type Observation } from "@/data/release";
import { applyFilter, companyRows, DEFAULT_FILTER, type MarketId } from "@/lib/benchmark";
import { fmtDate, fmtInt, fmtModelStamp, fmtRange, fmtUSD } from "@/lib/format";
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
    expect(page).toContain(`Matched postings ${fmtInt(view.summary.postings)} AI market · ${fmtInt(view.priced)} with a USD annual range`);
    expect(page).toContain(`Distinct employers ${fmtInt(view.summary.employers)} AI market · ${fmtInt(view.priced_employers)} with a USD annual range`);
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
    // A week when SpaceX's board has no such posting still has to publish: there is nothing to label.
    if (other.length) for (const component of [
      createElement(BenchmarkExplorer, { market: "ai", observations: other, state: ready, manifest: MANIFEST }),
      createElement(CompanyPostings, { rows: other, levels: MANIFEST.levels }),
    ]) expect(text(renderToStaticMarkup(component))).toContain("SpaceX — other roles · outside frontier-lab statistics");
    for (const component of [
      createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(CompanyComparison, { market: "ai", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(Methodology, { manifest: MANIFEST }),
    ]) expect(text(renderToStaticMarkup(component))).toContain(SPACEX_COHORT_NOTE);
  });

  it("withholds the crypto market median in both observed views (too few employers)", () => {
    const paid = applyFilter(screened, { ...DEFAULT_FILTER, market: "crypto" }).filter(inStatistics);
    const employers = new Set(paid.map((o) => o.company_id)).size;
    const thin = paid.length < rules.min_postings || employers < rules.min_employers;
    for (const component of [
      createElement(BenchmarkExplorer, { market: "crypto", observations: screened, state: ready, manifest: MANIFEST }),
      createElement(CompanyComparison, { market: "crypto", observations: screened, state: ready, manifest: MANIFEST }),
    ]) {
      const page = text(renderToStaticMarkup(component));
      if (!thin) continue;   // crypto reached the display rule, so its medians may show
      expect(page).not.toContain("Posting-weighted midpoint");
      expect(page).not.toContain("Posted range midpoint");
      expect(page).toContain(`${paid.length} postings with pay from ${employers} employers`);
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
    expect(page).toContain(market === "ai" ? "45.5%" : "Retained share of grant value — launched token 48.8%");
    if (market === "ai") expect(page).not.toContain("Not priced");
    else expect(page).toContain("Token not launched yet No market price to discount, so no value is put on it Not priced");
    expect(page).toContain(market === "ai" ? "$223,250" : market === "crypto" ? "$195,300" : "$204,600");
  });

  it("keeps headline, Method and market counts reconciled to the release, and distinguishes the two dates", () => {
    const page = text(renderToStaticMarkup(createElement(Home)));
    expect(page).toContain(`Postings ${fmtInt(observations.length)} total · all markets`);
    expect(page).toContain(`Postings from ${fmtInt(MANIFEST.counts.market_companies)} companies’ own job boards across all markets, including pay ranges where disclosed`);
    expect(page).toContain(`Companies ${fmtInt(new Set(observations.map((o) => o.company_id)).size)} total · all markets`);
    expect(page).toContain(`USD annual ranges · before screens ${fmtInt(observations.filter((o) => o.usd_annual_eligible).length)} total · all markets`);
    expect(page).toContain(`Release ${RELEASE_ID} Generated ${fmtDate(MANIFEST.generated_at)}`);
    expect(page).toContain(`Verified open on ${fmtDate(MANIFEST.observation_window.verified_open_on)}`);
    const flags = MANIFEST.counts.observation_flags as Record<string, number>;
    const notAnnual = Object.entries(flags).filter(([flag]) => flag.startsWith("pay_period_")).reduce((n, [, count]) => n + count, 0);
    expect(page).toContain(`monthly, hourly or unspecified-period ranges (${notAnnual})`);
    for (const market of ["ai", "crypto", "ai_crypto"] as MarketId[]) {
      const rows = applyFilter(screened, { ...DEFAULT_FILTER, market });
      const selector = text(renderToStaticMarkup(createElement(MarketSelector, { market, onChange: () => {}, manifest: MANIFEST })));
      expect(selector).toContain(
        `${MANIFEST.markets[market].label} market only: ${fmtInt(new Set(rows.map((o) => o.company_id)).size)} of ${fmtInt(MANIFEST.counts.market_companies)} companies · ` +
          `${fmtInt(rows.length)} of ${fmtInt(observations.length)} postings verified open in this release · ` +
          `${fmtInt(rows.filter((o) => o.usd_annual_eligible).length)} of ${fmtInt(observations.filter((o) => o.usd_annual_eligible).length)} with a USD annual range before screens`,
      );
    }
    const benchmark = text(renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })));
    const undated = applyFilter(screened, { ...DEFAULT_FILTER, market: "ai" }).filter((o) => !o.observed_at).length;
    if (undated) expect(benchmark).toContain(`${fmtInt(undated)} with no posting date`);
    else expect(benchmark).not.toContain("with no posting date");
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
      // Package B's example token starts as "not launched, or not sure": no value, and every total says it is left out.
      expect(page).toContain("launched tokens only: 48.8% retained");
      expect(page).toContain("Token grant value (FDV × allocation) $0 Not priced Not priced");
      expect(page).toContain("Token vesting — annual $0 Not priced Not priced");
      expect(page).toMatch(/Risk-adjusted token \(annual\) model assumption .*? \$0 Not priced Not priced/);
      expect(page).toMatch(/First-year total .*? \$380,500 \$255,000 \+ tokens −\$125,500 excl. unpriced tokens/);
      expect(page).toMatch(/Recurring annual total .*? \$380,500 \$230,000 \+ tokens −\$150,500 excl. unpriced tokens/);
      expect(page).toContain("$326,000 $230,000 + tokens −$96,000 excl. unpriced tokens");
      for (const priced of ["$75,000", "$18,750", "$273,750", "$248,750"]) expect(page).not.toContain(priced);
    }
    expect(page).toContain("$326,000");
  });
});

/**
 * Muse audit, 2026-12-20, finding 21: the release's age was nowhere on the page, the AI model
 * showed one version beside two dates, and a market's counts could be read as the release's
 * totals. Wording and labels only: every figure asserted here is one the page already showed.
 */
describe("Muse audit finding 21: release age, model dates, totals and subsets", () => {
  const home = text(renderToStaticMarkup(createElement(Home)));
  const method = text(renderToStaticMarkup(createElement(Methodology, { manifest: MANIFEST })));
  const m = MANIFEST;

  describe("release age", () => {
    it("is written after the release date in the reader's browser: 'Release 2026-12-14 · 6 days old' on Dec 20", () => {
      expect(`Release 2026-12-14${ageSuffix("2026-12-14", "2026-12-20")}`).toBe("Release 2026-12-14 · 6 days old");
      expect(`verified open on Dec 14, 2026${ageSuffix("2026-12-14", "2026-12-20", "ago", " (", ")")}`).toBe("verified open on Dec 14, 2026 (6 days ago)");
      expect(ageSuffix("2026-12-14", "2026-12-15")).toBe(" · 1 day old");
      expect(ageSuffix("2026-12-14", "2027-12-14")).toBe(" · 365 days old");
    });
    it("leaves the date alone when no age can be stated", () => {
      for (const [date, today] of [["latest", "2026-12-20"], [null, "2026-12-20"], ["2026-12-14", null], ["2026-12-14", "2026-12-13"], ["2026-02-31", "2026-12-20"]] as const) {
        expect([date, today, ageSuffix(date, today)]).toEqual([date, today, ""]);
      }
    });
    it("is never baked into the built page, which would go stale: the static HTML carries each date alone", () => {
      // Built once, read for weeks: the age is added in the browser, so the HTML must not hold one.
      expect(renderToStaticMarkup(createElement(ReleaseAge, { date: m.release_id }))).toBe("");
      expect(home).not.toMatch(/\bdays? (old|ago)\b|less than a day old/);
      // …and the three places a visitor reads the release date each carry the stamp's anchor.
      expect(home).toContain(`Verified open ${fmtDate(m.observation_window.verified_open_on)} Release ${m.release_id} `);
      expect(home).toContain(`verified open on ${m.observation_window.verified_open_on}. The AI market selected here covers`);
      expect(home).toContain(`Release ${m.release_id} Generated ${fmtDate(m.generated_at)}`);
    });
    it("is wired to the date it sits beside in the hero, the benchmarks section and Method", () => {
      const src = (...parts: string[]) => readFileSync(join(__dirname, "..", "..", ...parts), "utf8");
      expect(src("app", "page.tsx")).toMatch(/Release \{m\.release_id\}\s*<ReleaseAge date=\{m\.release_id\} \/>/);
      expect(src("components", "payup-app.tsx")).toMatch(/verified open on \{MANIFEST\.observation_window\.verified_open_on\}\s*<ReleaseAge date=\{MANIFEST\.observation_window\.verified_open_on\} form="ago" before=" \(" after="\)" \/>/);
      expect(src("components", "benchmark-explorer.tsx")).toMatch(/verified open on \{fmtDate\(manifest\.observation_window\.verified_open_on\)\}\s*<ReleaseAge date=\{manifest\.observation_window\.verified_open_on\} form="ago" before=" \(" after="\)" \/>/);
      expect(src("components", "methodology.tsx")).toMatch(/\{m\.release_id\}\s*<ReleaseAge date=\{m\.release_id\} \/>/);
    });
  });

  describe("model version and dates", () => {
    it("shows the AI model's version once, with each of its two dates labelled", () => {
      expect(fmtModelStamp(AI_MODEL)).toBe("AI model 1.1.1 (first published Sep 11, 2026 as version 1.1.0; bands last corrected Dec 20, 2026)");
      expect(method).toContain(`${fmtModelStamp(AI_MODEL)}: ${AI_MODEL.sourceNote}`);
      expect(method).not.toContain("AI model 1.1.1 (Sep 11, 2026)");
      // The note's own date for 1.1.1 is the correction date the stamp gives.
      expect(AI_MODEL.sourceNote).toContain(`Version ${AI_MODEL.version} (${fmtDate(AI_MODEL.bandsCorrected?.on)}) corrects two Applied AI engineer bands`);
    });
    it("leaves the crypto model, which has one date, as it was", () => {
      expect(fmtModelStamp(CRYPTO_MODEL)).toBe("Crypto model 2026.02 (Feb 27, 2026)");
      expect(method).toContain(`Crypto model 2026.02 (Feb 27, 2026): ${CRYPTO_MODEL.sourceNote}`);
    });
  });

  describe("totals and subsets", () => {
    it("labels the headline counts as all-market totals", () => {
      expect(home).toContain(`Postings ${fmtInt(m.counts.observations)} total · all markets`);
      expect(home).toContain(`Companies ${fmtInt(m.counts.market_companies)} total · all markets`);
      expect(home).toContain(`USD annual ranges · before screens ${fmtInt(m.counts.usd_annual_eligible)} total · all markets`);
      expect(home).not.toContain("Postings in market");
      expect(method).toContain(`All markets · total ${fmtInt(m.counts.observations)} postings · ${fmtInt(m.counts.market_companies)} companies`);
      expect(method).toContain(`USD annual ranges · before screens ${fmtInt(m.counts.usd_annual_eligible)} · all markets`);
    });
    it("labels each market's counts as that market's, against the total", () => {
      expect(home).toContain(`The AI market selected here covers ${fmtInt(m.markets.ai.companies)} of them.`);
      expect(home).toContain(`Loading the release’s ${fmtInt(m.counts.observations)} observations (all markets)`);
      const byMarket = Object.values(m.markets).map((k) => `${k.label} ${fmtInt(k.open_postings)} postings from ${fmtInt(k.companies)} ${k.companies === 1 ? "company" : "companies"}`).join(" · ");
      expect(method).toContain(`Figures marked “all markets”, here and at the top of the page, are totals across every market. By market: ${byMarket}.`);
      expect(method).toContain("Every figure in the benchmark and company views is for the market selected there, so it is a part of these totals, not the total.");
    });
    it("says the markets overlap only when they do", () => {
      // One posting, or one company, in two markets is in each market's count and once in the total.
      const inMarkets = observations.reduce((n, o) => n + o.markets.length, 0);
      const overlap = "The markets overlap, so they add up to more than the totals";
      expect(inMarkets > observations.length).toBe(Object.values(m.markets).reduce((n, k) => n + k.open_postings, 0) > m.counts.observations);
      if (inMarkets > observations.length) expect(method).toContain(overlap);
      else expect(method).not.toContain(overlap);
      const apart = { ...m, counts: { ...m.counts, observations: Object.values(m.markets).reduce((n, k) => n + k.open_postings, 0), market_companies: Object.values(m.markets).reduce((n, k) => n + k.companies, 0) } };
      expect(text(renderToStaticMarkup(createElement(Methodology, { manifest: apart })))).not.toContain(overlap);
    });
    it.runIf(RELEASE_ID === "2026-12-14")("2026-12-14: 10,069 postings from 158 companies in all, 9,987 from 150 in the AI market", () => {
      expect(home).toContain("Postings 10,069 total · all markets");
      expect(home).toContain("Companies 158 total · all markets");
      expect(home).toContain("AI market only: 150 of 158 companies · 9,987 of 10,069 postings verified open in this release · 5,506 of 5,555 with a USD annual range before screens");
      expect(method).toContain("By market: AI 9,987 postings from 150 companies · Crypto 82 postings from 8 companies · AI × Crypto 4 postings from 1 company. The markets overlap");
      const benchmarks = text(renderToStaticMarkup(createElement(BenchmarkExplorer, { market: "ai", observations: screened, state: ready, manifest: MANIFEST })));
      expect(benchmarks).toContain("Matched postings 9,987 AI market · 5,506 with a USD annual range");
      expect(benchmarks).toContain("Distinct employers 150 AI market · ");
    });
  });

  describe("companies the release leaves out", () => {
    it("names them and gives the release's reason, in its own quality check (unchanged by this audit)", () => {
      const orphans = m.quality_checks.find((c) => c.name === "orphan_store_companies_excluded");
      expect(orphans).toBeDefined();
      expect(method).toContain(`orphan store companies excluded ${orphans!.detail}`);
    });
    it.runIf(RELEASE_ID === "2026-12-14")("2026-12-14: six companies, not in the monitor's current configuration", () => {
      expect(method).toContain("orphan store companies excluded 6 store companies not in current config, excluded: ['Anysphere (Cursor)', 'Cycles', 'Featherless AI', 'Tempo', 'Vibiz', 'xAI']");
      expect(method).toContain("company not in labs config or cohorts 431");
    });
  });
});

