import { describe, expect, it } from "vitest";
import type { Observation } from "@/data/release";
import { benchmark, companyRows, DEFAULT_FILTER } from "@/lib/benchmark";
import {
  pageCohort,
  BLANKET_MIN_POSTINGS,
  BLANKET_MIN_SPREAD,
  blanketRanges,
  describeView,
  inStatistics,
  leftOut,
  releaseAsOf,
  screenedExamples,
  screenFacts,
  screenObservations,
  STALE_AFTER_MONTHS,
  staleCutoff,
} from "@/lib/screen";
import { summarize } from "@/lib/stats";

const RULES = { min_postings: 20, min_employers: 5 };
const AS_OF = "2026-12-14";

/** A current, priced, full-time posting. Each index gets its own employer unless told otherwise. */
function obs(i: number, p: Partial<Observation> = {}): Observation {
  return {
    id: `o${i}`,
    company_id: `ashby:c${i}`,
    company: `Co ${i}`,
    cohort: "applied_ai",
    markets: ["ai"],
    title: "Software Engineer",
    role_family: "software_engineer",
    role_family_confidence: "high",
    level: "senior",
    level_confidence: "high",
    employment_type: "unspecified",
    location_raw: "San Francisco, CA",
    country: "US",
    metro: "sf_bay_area",
    work_arrangement: "unspecified",
    geo_confidence: "high",
    evidence_kind: "employer_posting",
    component: "base_salary",
    component_confidence: "high",
    currency: "USD",
    pay_period: "annual",
    pay_period_confidence: "medium",
    amount_low: 150_000 + i * 1000,
    amount_high: 250_000 + i * 1000,
    range_swapped: false,
    source_text: "$150K - $250K",
    source_url: `https://jobs.example.com/${i}`,
    observed_at: "2026-06-15",
    fetched_at: AS_OF,
    equity_offered: true,
    usd_annual_eligible: true,
    exclusion_reasons: [],
    ...p,
  };
}
const unpriced = (i: number, p: Partial<Observation> = {}) =>
  obs(i, { amount_low: null, amount_high: null, currency: null, source_text: null, usd_annual_eligible: false, exclusion_reasons: ["no_posted_range"], ...p });
/** `n` postings from one employer, all on the same range. */
const repeated = (n: number, employer: string, low: number, high: number, start = 1000) =>
  Array.from({ length: n }, (_, i) => obs(start + i, { company_id: employer, company: employer, amount_low: low, amount_high: high, title: `Role ${i}` }));
const reasons = (rows: Observation[], asOf: string | null = AS_OF) => screenObservations(rows, asOf).map((o) => o.left_out);

describe("SpaceX page cohort", () => {
  it("admits the four AI research and engineering families, retaining all other roles in the market", () => {
    const row = obs(1, { company_id: "greenhouse_program:spacex", cohort: "frontier_lab" });
    for (const role_family of ["research_scientist", "research_engineer", "ai_infrastructure_engineer", "applied_ai_engineer"]) {
      expect(pageCohort({ ...row, role_family })).toBe("frontier_lab");
    }
    for (const role_family of ["software_engineer", "forward_deployed_engineer", "data_scientist", "skilled_trades_facilities", "other"]) {
      const [screened] = screenObservations([{ ...row, role_family }], AS_OF);
      expect(screened.cohort).toBe("spacex_other_roles");
      expect(screened.markets).toEqual(["ai"]);
      expect(inStatistics(screened)).toBe(true);
    }
    expect(pageCohort({ ...row, company_id: "ashby:another-lab" })).toBe("frontier_lab");
    expect(pageCohort({ ...row, cohort: "physical_ai_robotics" })).toBe("physical_ai_robotics");
  });
});

describe("the cutoff for old postings", () => {
  it("is the same day twelve months before the release's verified-open date", () => {
    expect(STALE_AFTER_MONTHS).toBe(12);
    expect(staleCutoff("2026-12-14")).toBe("2025-12-14");
    expect(staleCutoff("2026-01-15")).toBe("2025-01-15");
    expect(staleCutoff("2026-12-14T13:37:31.401207+00:00")).toBe("2025-12-14");
  });
  it("lands on the last day of the month when the day does not exist there", () => {
    expect(staleCutoff("2028-02-29")).toBe("2027-02-28");
    expect(staleCutoff("2026-03-31", 1)).toBe("2026-02-28");
    expect(staleCutoff("2026-01-31", 1)).toBe("2025-12-31");
    expect(staleCutoff("2026-05-31", 18)).toBe("2024-11-30");
  });
  it("is null when there is no date to count back from", () => {
    expect(staleCutoff(null)).toBeNull();
    expect(staleCutoff(undefined)).toBeNull();
    expect(staleCutoff("")).toBeNull();
    expect(staleCutoff("December 2026")).toBeNull();
  });
  it("counts back from the verified-open date, or the release id when that is missing", () => {
    expect(releaseAsOf({ observation_window: { verified_open_on: "2026-12-14" }, release_id: "2026-12-20" })).toBe("2026-12-14");
    expect(releaseAsOf({ observation_window: { verified_open_on: null }, release_id: "2026-12-20" })).toBe("2026-12-20");
    expect(releaseAsOf({ observation_window: { verified_open_on: null }, release_id: "latest" })).toBeNull();
  });
});

describe("old postings", () => {
  it("leaves out a posting dated before the cutoff and keeps one dated on it", () => {
    const [onCutoff, dayBefore, recent, tenYears] = screenObservations(
      [obs(1, { observed_at: "2025-12-14" }), obs(2, { observed_at: "2025-12-13" }), obs(3, { observed_at: "2026-12-14" }), obs(4, { observed_at: "2016-02-08" })],
      AS_OF,
    );
    expect([onCutoff.historical, onCutoff.left_out]).toEqual([false, []]);
    expect([dayBefore.historical, dayBefore.left_out]).toEqual([true, ["stale_posting"]]);
    expect([recent.historical, recent.left_out]).toEqual([false, []]);
    expect([tenYears.historical, tenYears.left_out]).toEqual([true, ["stale_posting"]]);
  });
  it("keeps a posting with no date: there is no evidence it is old", () => {
    const [undated] = screenObservations([obs(1, { observed_at: null })], AS_OF);
    expect([undated.historical, undated.left_out]).toEqual([false, []]);
  });
  it("marks an old posting without pay as historical, with nothing to leave out", () => {
    const [old] = screenObservations([unpriced(1, { observed_at: "2021-05-13" })], AS_OF);
    expect(old.historical).toBe(true);
    expect(old.left_out).toEqual([]);
    expect(inStatistics(old)).toBe(false);
  });
  it("applies no age rule when the release has no date", () => {
    const [old] = screenObservations([obs(1, { observed_at: "2016-02-08" })], null);
    expect([old.historical, old.left_out]).toEqual([false, []]);
  });
});

describe("blanket ranges", () => {
  it("flags one employer repeating one range that is at least three times as wide as its bottom on ten or more postings", () => {
    expect([BLANKET_MIN_POSTINGS, BLANKET_MIN_SPREAD]).toEqual([10, 3]);
    expect(reasons(repeated(10, "greenhouse:wide", 100_000, 300_000))).toEqual(Array(10).fill(["blanket_range"]));
    expect(reasons(repeated(76, "greenhouse:wide", 100_000, 500_000)).every((r) => r.length === 1 && r[0] === "blanket_range")).toBe(true);
  });
  it("does not flag nine postings, or ten on a narrower range", () => {
    expect(reasons(repeated(9, "greenhouse:wide", 100_000, 500_000))).toEqual(Array(9).fill([]));
    expect(reasons(repeated(10, "greenhouse:wide", 100_000, 299_999))).toEqual(Array(10).fill([]));
    expect(reasons(repeated(40, "ashby:normal", 200_000, 400_000))).toEqual(Array(40).fill([]));
  });
  it("counts per employer and per exact range — neighbours are not pooled", () => {
    const twoEmployers = [...repeated(6, "ashby:a", 100_000, 500_000, 0), ...repeated(6, "ashby:b", 100_000, 500_000, 100)];
    expect(reasons(twoEmployers)).toEqual(Array(12).fill([]));
    const twoRanges = [...repeated(6, "ashby:a", 100_000, 500_000, 0), ...repeated(6, "ashby:a", 100_000, 490_000, 100)];
    expect(reasons(twoRanges)).toEqual(Array(12).fill([]));
  });
  it("counts only postings the release treats as a USD annual range", () => {
    const rows = [
      ...repeated(9, "ashby:a", 100_000, 500_000, 0),
      obs(50, { company_id: "ashby:a", amount_low: 100_000, amount_high: 500_000, currency: "GBP", usd_annual_eligible: false, exclusion_reasons: ["non_usd"] }),
    ];
    expect(blanketRanges(rows).size).toBe(0);
    expect(reasons(rows)).toEqual(Array(10).fill([]));
  });
  it("is decided across the whole release, so it survives any filter applied afterwards", () => {
    const families = ["software_engineer", "legal_finance", "gtm_sales"];
    const all = repeated(12, "greenhouse:wide", 100_000, 500_000).map((o, i) => ({ ...o, role_family: families[i % 3] }));
    const legal = screenObservations(all, AS_OF).filter((o) => o.role_family === "legal_finance");
    expect(legal.length).toBe(4);
    expect(legal.every((o) => o.left_out.includes("blanket_range"))).toBe(true);
    // Screening the filtered slice instead would miss it — which is why the page screens first.
    expect(reasons(all.filter((o) => o.role_family === "legal_finance"))).toEqual(Array(4).fill([]));
  });
});

describe("single figures", () => {
  it("leaves out a range whose two ends are the same number", () => {
    const [single, range] = screenObservations([obs(1, { amount_low: 50_000, amount_high: 50_000, source_text: "$50K" }), obs(2, { amount_low: 50_000, amount_high: 50_001 })], AS_OF);
    expect(single.left_out).toEqual(["single_figure"]);
    expect(range.left_out).toEqual([]);
  });
  it("ignores a single figure the release already excludes", () => {
    const [monthly] = screenObservations(
      [obs(1, { amount_low: 10_000, amount_high: 10_000, pay_period: "monthly", usd_annual_eligible: false, exclusion_reasons: ["pay_period_monthly", "employment_intern"] })],
      AS_OF,
    );
    expect(monthly.left_out).toEqual([]);
  });
});

describe("what a view reports", () => {
  // 30 clean postings from 30 employers; then 4 old, 12 on a blanket range (2 of them also old), 3 single figures (1 also old), 5 with no pay.
  const clean = Array.from({ length: 30 }, (_, i) => obs(i));
  const old = Array.from({ length: 4 }, (_, i) => obs(100 + i, { observed_at: `2024-0${i + 1}-10`, amount_low: 900_000, amount_high: 1_000_000 }));
  const blanket = repeated(12, "greenhouse:wide", 100_000, 500_000, 200).map((o, i) => (i < 2 ? { ...o, observed_at: "2023-03-03" } : o));
  const single = [obs(300, { amount_low: 350_000, amount_high: 350_000 }), obs(301, { amount_low: 70_000, amount_high: 70_000 }), obs(302, { amount_low: 80_000, amount_high: 80_000, observed_at: "2025-01-01" })];
  const noPay = Array.from({ length: 5 }, (_, i) => unpriced(400 + i, { observed_at: i === 0 ? "2022-02-02" : "2026-11-01" }));
  const ALL = screenObservations([...clean, ...old, ...blanket, ...single, ...noPay], AS_OF);

  it("counts each left-out posting once in the total and once under every rule it trips", () => {
    expect(leftOut(ALL)).toEqual({ total: 19, stale_posting: 7, blanket_range: 12, single_figure: 3 });
    expect(ALL.filter(inStatistics).length).toBe(30);
  });
  it("keeps every count of postings as it was and changes only the bands", () => {
    const before = summarize(ALL, RULES);
    const { summary: after, ...facts } = describeView(ALL, RULES);
    for (const key of ["postings", "employers", "with_posted_range", "disclosure_coverage_pct", "posted_window"] as const) expect(after[key]).toEqual(before[key]);
    expect(before.usd_annual_eligible).toBe(49);
    expect(after.usd_annual_eligible).toBe(30);
    expect(after.eligible_employers).toBe(30);
    expect(before.posted_high?.max).toBe(1_000_000);
    expect(after.posted_high?.max).toBe(279_000);
    expect(after.posted_low?.min).toBe(150_000);
    expect(after.top_employer?.postings).toBe(1);
    expect(before.top_employer).toEqual({ company_id: "greenhouse:wide", postings: 12, share_pct: 24 });
    expect(facts).toEqual({
      priced: 49,
      priced_employers: 38,
      left_out: { total: 19, stale_posting: 7, blanket_range: 12, single_figure: 3 },
      historical: { postings: 8, oldest: "2022-02-02" },
      current_window: { min: "2026-06-15", max: "2026-11-01" },
      undated_postings: 0,
    });
    expect(screenFacts(ALL)).toEqual(facts);
  });
  it("is the release's own statistic when no screen is passed", () => {
    const plain = [...clean, ...old, ...blanket, ...single, ...noPay];
    expect(summarize(ALL, RULES)).toEqual(summarize(plain, RULES));
    expect(companyRows(ALL)).toEqual(companyRows(plain));
  });
  it("reports no current window when every dated posting is old", () => {
    const facts = screenFacts(screenObservations(old, AS_OF));
    expect(facts.current_window).toBeNull();
    expect(facts.historical).toEqual({ postings: 4, oldest: "2024-01-10" });
  });
  it("applies the display rule to the postings that are left", () => {
    // 24 priced postings from 6 employers clear the rule; 8 of them are single figures, leaving 16.
    const rows = screenObservations(
      Array.from({ length: 24 }, (_, i) => obs(i, { company_id: `ashby:c${i % 6}`, ...(i < 8 ? { amount_low: 200_000, amount_high: 200_000 } : {}) })),
      AS_OF,
    );
    const filter = { ...DEFAULT_FILTER, market: "ai" as const };
    expect(benchmark(rows, filter, RULES).strict.summary.meets_display_rule).toBe(true);
    const screened = benchmark(rows, filter, RULES, inStatistics);
    expect(screened.strict.summary.usd_annual_eligible).toBe(16);
    expect(screened.strict.summary.meets_display_rule).toBe(false);
    expect(screened.broadened).toBeNull();
  });
  it("leaves left-out postings out of each company's medians and of the shares", () => {
    const rows = screenObservations([...repeated(12, "greenhouse:wide", 100_000, 500_000), obs(1, { company_id: "greenhouse:wide", amount_low: 100_000, amount_high: 177_000 }), obs(2)], AS_OF);
    const wide = (list: ReturnType<typeof companyRows>) => list.find((c) => c.company_id === "greenhouse:wide")!;
    expect(wide(companyRows(rows))).toMatchObject({ open_postings: 13, usd_annual_eligible: 13, posted_high_p50: 500_000, share_of_market_eligible_pct: 93 });
    expect(wide(companyRows(rows, inStatistics))).toMatchObject({ open_postings: 13, usd_annual_eligible: 1, posted_low_p50: 100_000, posted_high_p50: 177_000, share_of_market_eligible_pct: 50 });
  });
});

describe("examples", () => {
  it("show postings that are in the statistics, and the left-out ones only when there is room", () => {
    const rows = screenObservations([...Array.from({ length: 5 }, (_, i) => obs(i)), obs(50, { amount_low: 90_000, amount_high: 90_000 }), obs(51, { observed_at: "2020-01-01" }), unpriced(60)], AS_OF);
    const roomy = screenedExamples(rows, 12);
    expect(roomy.map((o) => o.id)).toEqual(["o0", "o1", "o2", "o3", "o4", "o50", "o51"]);
    expect(roomy.slice(0, 5).every(inStatistics)).toBe(true);
    expect(roomy.slice(5).map((o) => o.left_out)).toEqual([["single_figure"], ["stale_posting"]]);
    expect(screenedExamples(rows, 5).every(inStatistics)).toBe(true);
    expect(screenedExamples(rows, 6).map((o) => o.id)).toEqual(["o0", "o1", "o2", "o3", "o4", "o50"]);
  });
});
