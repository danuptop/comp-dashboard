/**
 * The screens in src/lib/screen.ts, held against the release the site ships. Everything
 * here except the last block is true of any release, so a data-only refresh keeps passing;
 * the last block pins the 2026-12-14 figures the screens were written for and skips itself
 * once a newer release is the shipped one.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { hydrate, MANIFEST, RELEASE_ID, type ColumnarPayload } from "@/data/release";
import { applyFilter, benchmark, companyRows, DEFAULT_FILTER, optionsFor, type MarketId } from "@/lib/benchmark";
import { BLANKET_MIN_POSTINGS, BLANKET_MIN_SPREAD, describeView, inStatistics, leftOut, pageCohort, releaseAsOf, screenObservations, SPACEX_AI_FAMILIES, SPACEX_OTHER_COHORT, staleCutoff } from "@/lib/screen";
import { summarize } from "@/lib/stats";

const REL = join(__dirname, "..", "..", "..", "public", "data", "ai-comp", RELEASE_ID);
const observations = hydrate(JSON.parse(readFileSync(join(REL, "observations.json"), "utf8")) as ColumnarPayload);
const rules = MANIFEST.display_rules;
const asOf = releaseAsOf(MANIFEST);
const cutoff = staleCutoff(asOf);
const screened = screenObservations(observations, asOf);
const used = screened.filter(inStatistics);
const MARKETS: MarketId[] = ["ai", "crypto", "ai_crypto"];

describe("screens on the shipped release", () => {
  it("has a verified-open date to count back from, so the age rule cannot switch itself off", () => {
    expect(MANIFEST.observation_window.verified_open_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(asOf).toBe(MANIFEST.observation_window.verified_open_on);
    expect(cutoff).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((cutoff as string) < (asOf as string)).toBe(true);
  });

  it("keeps every posting and all released fields except the explicit page cohort correction", () => {
    expect(screened.length).toBe(observations.length);
    screened.forEach((o, i) => {
      const { historical, left_out, ...released } = o;
      expect(released).toEqual({ ...observations[i], cohort: pageCohort(observations[i]) });
      expect(typeof historical).toBe("boolean");
      expect(Array.isArray(left_out)).toBe(true);
    });
    expect(screened.filter((o) => o.usd_annual_eligible).length).toBe(MANIFEST.counts.usd_annual_eligible);
  });

  it("keeps only SpaceX's AI families in frontier labs without altering the released rows", () => {
    const original = JSON.stringify(observations);
    const corrected = screenObservations(observations, asOf);
    expect(JSON.stringify(observations)).toBe(original);
    for (const [i, row] of corrected.entries()) {
      const source = observations[i];
      const other = source.company_id === "greenhouse_program:spacex" && source.cohort === "frontier_lab" && !SPACEX_AI_FAMILIES.some((f) => f === source.role_family);
      expect(row.cohort).toBe(other ? SPACEX_OTHER_COHORT : source.cohort);
      expect(row.markets).toEqual(source.markets);
    }
    // Re-screening is harmless; old release shapes need no additional fields.
    expect(screenObservations(corrected, asOf)).toEqual(corrected);
  });

  it.each(MARKETS)("menu counts equal actual matches in market %s", (market) => {
    for (const key of ["role_family", "level", "cohort", "work_arrangement", "metro", "country"] as const) {
      for (const option of optionsFor(screened, market, key)) {
        const patch = key === "metro" ? { geo: `metro:${option.value}` } : key === "country" ? { geo: option.value } : { [key]: option.value };
        expect(applyFilter(screened, { ...DEFAULT_FILTER, market, ...patch }).length).toBe(option.n);
      }
    }
  });

  it("uses no posting that is old, a single figure, or on a blanket range", () => {
    expect(used.length).toBeGreaterThan(0);
    const perRange = new Map<string, number>();
    for (const o of used) {
      expect(o.usd_annual_eligible).toBe(true);
      if (o.observed_at) expect(o.observed_at >= (cutoff as string)).toBe(true);
      expect(o.amount_low as number).toBeLessThan(o.amount_high as number);
      if ((o.amount_high as number) >= BLANKET_MIN_SPREAD * (o.amount_low as number)) {
        const key = `${o.company_id}|${o.amount_low}|${o.amount_high}`;
        perRange.set(key, (perRange.get(key) ?? 0) + 1);
      }
    }
    // No employer is left repeating one very wide range across many postings.
    for (const [key, n] of perRange) expect([key, n < BLANKET_MIN_POSTINGS]).toEqual([key, true]);
  });

  it("leaves out only postings that had a USD annual range, and accounts for every one of them", () => {
    for (const o of screened) if (o.left_out.length > 0) expect(o.usd_annual_eligible).toBe(true);
    const counts = leftOut(screened);
    expect(used.length + counts.total).toBe(MANIFEST.counts.usd_annual_eligible);
    expect(counts.stale_posting + counts.blanket_range + counts.single_figure).toBeGreaterThanOrEqual(counts.total);
  });

  it.each(MARKETS)("changes the bands in market %s and none of its counts of postings", (market) => {
    const rows = applyFilter(screened, { ...DEFAULT_FILTER, market });
    const released = summarize(rows, rules);
    const view = describeView(rows, rules);
    for (const key of ["postings", "employers", "with_posted_range", "disclosure_coverage_pct", "posted_window"] as const) expect(view.summary[key]).toEqual(released[key]);
    expect(view.priced).toBe(released.usd_annual_eligible);
    expect(view.priced_employers).toBe(released.eligible_employers);
    expect(view.summary.usd_annual_eligible).toBe(view.priced - view.left_out.total);
    expect(view.summary.posted_midpoint?.n ?? 0).toBe(view.summary.usd_annual_eligible);
    // Company rows: same companies and open postings, and never more postings with pay than the release has.
    const before = new Map(companyRows(rows).map((c) => [c.company_id, c]));
    const after = companyRows(rows, inStatistics);
    expect(after.length).toBe(before.size);
    for (const c of after) {
      expect(c.open_postings).toBe(before.get(c.company_id)?.open_postings);
      expect(c.usd_annual_eligible).toBeLessThanOrEqual(before.get(c.company_id)?.usd_annual_eligible ?? -1);
    }
  });
});

describe.runIf(RELEASE_ID === "2026-12-14")("the 2026-12-14 release, as audited on 2026-12-20", () => {
  const cohort = (id: string) => screened.filter((o) => o.markets.includes("ai") && o.cohort === id);

  it("frontier labs keep 26 SpaceX AI postings and still meet the display rule with five employers", () => {
    const prior = screened.map((o, i) => ({ ...o, cohort: observations[i].cohort }));
    const before = summarize(prior.filter((o) => o.cohort === "frontier_lab"), rules, inStatistics);
    const result = benchmark(screened, { ...DEFAULT_FILTER, cohort: "frontier_lab" }, rules, inStatistics);
    const after = result.strict.summary;
    expect(summarize(prior.filter((o) => o.cohort === "frontier_lab"), rules).posted_midpoint?.p50).toBe(300000);
    expect(summarize(result.strict.rows, rules).posted_midpoint?.p50).toBe(320000);
    expect([before.postings, before.usd_annual_eligible, before.posted_midpoint?.p50]).toEqual([2614, 1384, 294000]);
    expect([after.postings, after.usd_annual_eligible, after.eligible_employers, after.posted_midpoint?.p50]).toEqual([2256, 1188, 5, 310000]);
    expect([after.posted_midpoint?.p25, after.posted_midpoint?.p75, after.company_balanced_midpoint_p50, after.employer_hhi]).toEqual([257500, 395000, 302500, 4533]);
    expect(after.meets_display_rule).toBe(true);
    expect(result.broadened).toBeNull();
    const spacex = screened.filter((o) => o.company_id === "greenhouse_program:spacex");
    expect([spacex.length, spacex.filter((o) => o.cohort === "frontier_lab").length, spacex.filter((o) => o.cohort === SPACEX_OTHER_COHORT).length]).toEqual([384, 26, 358]);
    expect(companyRows(spacex, inStatistics)[0]).toMatchObject({ cohort: "mixed", open_postings: 384, usd_annual_eligible: 220 });
    expect(summarize(screened, rules, inStatistics)).toEqual(summarize(prior, rules, inStatistics));
  });

  it("counts back to 2025-12-14 and finds 659 older postings, 372 of them with pay, the oldest from 2016", () => {
    expect(cutoff).toBe("2025-12-14");
    const old = screened.filter((o) => o.historical);
    expect(old.length).toBe(659);
    expect(old.filter((o) => o.usd_annual_eligible).length).toBe(372);
    expect(old.map((o) => o.observed_at).sort()[0]).toBe("2016-02-08");
  });

  it("finds the one $100K–$500K range on 76 Tenstorrent postings, and one other blanket range", () => {
    const blanket = screened.filter((o) => o.left_out.includes("blanket_range"));
    const byRange = new Map<string, number>();
    for (const o of blanket) byRange.set(`${o.company} ${o.amount_low}-${o.amount_high}`, (byRange.get(`${o.company} ${o.amount_low}-${o.amount_high}`) ?? 0) + 1);
    expect([...byRange.entries()].sort()).toEqual([["Mercor 160000-500000", 11], ["Tenstorrent 100000-500000", 76]]);
  });

  it("finds 80 single figures, the $50K senior security engineer among them", () => {
    const single = screened.filter((o) => o.left_out.includes("single_figure"));
    expect(single.length).toBe(80);
    expect(single.some((o) => o.amount_low === 50_000 && o.role_family === "security_engineer" && o.level === "senior")).toBe(true);
  });

  it("leaves 523 of 5,555 priced postings out and computes on the other 5,032", () => {
    expect(leftOut(screened)).toEqual({ total: 523, stale_posting: 372, blanket_range: 87, single_figure: 80 });
    expect(used.length).toBe(5032);
  });

  it("AI hardware & silicon: the blanket range no longer sets the top of the band", () => {
    const rows = cohort("ai_hardware_silicon");
    const before = summarize(rows, rules);
    const after = describeView(rows, rules);
    expect(before.usd_annual_eligible).toBe(281);
    expect([before.posted_low?.p25, before.posted_low?.p50, before.posted_low?.p75]).toEqual([100_000, 150_000, 200_000]);
    expect([before.posted_midpoint?.p25, before.posted_midpoint?.p50, before.posted_midpoint?.p75]).toEqual([212_500, 250_250, 300_000]);
    expect([before.posted_high?.p25, before.posted_high?.p50, before.posted_high?.p75, before.posted_high?.max]).toEqual([250_000, 325_000, 500_000, 500_000]);
    expect(before.top_employer).toEqual({ company_id: "greenhouse:tenstorrent", postings: 78, share_pct: 28 });
    expect([before.company_balanced_midpoint_p50, before.employer_hhi]).toEqual([250_000, 2213]);

    expect(after.left_out).toEqual({ total: 92, stale_posting: 25, blanket_range: 76, single_figure: 0 });
    expect(after.summary.usd_annual_eligible).toBe(189);
    expect([after.summary.posted_low?.p25, after.summary.posted_low?.p50, after.summary.posted_low?.p75]).toEqual([150_000, 175_827, 200_000]);
    expect([after.summary.posted_midpoint?.p25, after.summary.posted_midpoint?.p50, after.summary.posted_midpoint?.p75]).toEqual([195_000, 225_000, 262_500]);
    expect([after.summary.posted_high?.p25, after.summary.posted_high?.p50, after.summary.posted_high?.p75, after.summary.posted_high?.max]).toEqual([225_000, 275_000, 350_000, 409_200]);
    expect(after.summary.top_employer).toEqual({ company_id: "greenhouse:sambanovasystems", postings: 63, share_pct: 33 });
    expect([after.summary.company_balanced_midpoint_p50, after.summary.employer_hhi]).toEqual([217_500, 2658]);
    expect(after.summary.meets_display_rule).toBe(true);
  });

  it("the whole AI market: 515 of 5,506 priced postings left out", () => {
    const rows = screened.filter((o) => o.markets.includes("ai"));
    const before = summarize(rows, rules);
    const after = describeView(rows, rules);
    expect(after.left_out).toEqual({ total: 515, stale_posting: 364, blanket_range: 87, single_figure: 80 });
    expect(after.historical).toEqual({ postings: 640, oldest: "2016-02-08" });
    expect(after.current_window).toEqual({ min: "2025-12-15", max: "2026-12-14" });
    expect([before.usd_annual_eligible, before.posted_low?.p50, before.posted_midpoint?.p50, before.posted_high?.p50, before.posted_high?.p75, before.company_balanced_midpoint_p50]).toEqual([5506, 198_000, 237_500, 275_000, 350_000, 223_750]);
    const s = after.summary;
    expect([s.usd_annual_eligible, s.posted_low?.p50, s.posted_midpoint?.p50, s.posted_high?.p50, s.posted_high?.p75, s.company_balanced_midpoint_p50]).toEqual([4991, 199_000, 234_000, 270_000, 339_000, 217_500]);
  });
});
