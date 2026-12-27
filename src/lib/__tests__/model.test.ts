import { describe, expect, it } from "vitest";
import { AI_BASE_CATEGORIES, AI_MODEL, AI_TC_REFERENCES } from "@/data/ai-model";
import { CRYPTO_MODEL } from "@/data/crypto-model";
import type { RoleCategory } from "@/data/model-types";
import { adjustedBase, bandMatrixIssues, levelTierForScore, retainedAfterDiscounts } from "@/lib/model";

const k = (n: number) => n * 1000;
/** One category from five [min, mid, max] rows in $K, Junior → Executive. */
function row(key: string, rows: [number, number, number][]): Pick<RoleCategory, "key" | "bands"> {
  const [JUNIOR, MID, SENIOR, LEAD, EXECUTIVE] = rows.map(([min, mid, max]) => ({ min: k(min), mid: k(mid), max: k(max) }));
  return { key, bands: { JUNIOR, MID, SENIOR, LEAD, EXECUTIVE } };
}

describe("Up Top model arithmetic", () => {
  it("reproduces the calculator's worked example (crypto: senior protocol engineer, Singapore, Series A, Rust+Solana, score 85)", () => {
    const cat = CRYPTO_MODEL.categories.find((c) => c.key === "PROTOCOL_INFRA")!;
    const r = adjustedBase({
      band: cat.bands.SENIOR,
      score: 85,
      tiers: CRYPTO_MODEL.levelTiers,
      geo: CRYPTO_MODEL.geo.find((g) => g.key === "SINGAPORE")!,
      stage: CRYPTO_MODEL.stage.find((s) => s.key === "SERIES_A")!,
      scarcity: CRYPTO_MODEL.scarcity.filter((s) => s.key === "RUST_SOLANA"),
    });
    expect(r.baseMid).toBe(210_000);
    expect(r.tier.key).toBe("STRONG");
    // 210,000 × 1.00 × 0.72 × 0.93 × 1.15 = 161,708.4 (the old static page text said $161,762; the interactive calculator never did)
    expect(r.adjustedBase).toBe(161_708);
  });
  it("score tiers are contiguous and cover 0–100", () => {
    for (const model of [CRYPTO_MODEL, AI_MODEL]) {
      const tiers = [...model.levelTiers].sort((a, b) => a.minScore - b.minScore);
      expect(tiers[0].minScore).toBe(0);
      expect(tiers[tiers.length - 1].maxScore).toBe(100);
      for (let i = 1; i < tiers.length; i++) expect(tiers[i].minScore).toBe(tiers[i - 1].maxScore + 1);
      expect(levelTierForScore(90, model.levelTiers).key).toBe("TOP_SHELF");
      expect(levelTierForScore(49, model.levelTiers).key).toBe("HARD_PASS");
    }
  });
  it("every band in every model is a real range with its midpoint inside, and no level pays less than the one below", () => {
    // toEqual([]) rather than a count, so a failure names the category, level and problem.
    expect(bandMatrixIssues(CRYPTO_MODEL.categories)).toEqual([]);
    expect(bandMatrixIssues(AI_MODEL.categories)).toEqual([]);
  });
  it("FDE is a total-compensation reference and is excluded from base-salary calculation", () => {
    expect(AI_TC_REFERENCES.map((c) => c.key)).toEqual(["FORWARD_DEPLOYED_ENGINEER"]);
    expect(AI_BASE_CATEGORIES.some((c) => c.key === "FORWARD_DEPLOYED_ENGINEER")).toBe(false);
    expect(AI_TC_REFERENCES[0].source?.url).toMatch(/getperspective/);
    expect(AI_TC_REFERENCES[0].bands.SENIOR.mid).toBe(385_000);
  });
  it("discount stacks are haircuts: launched crypto tokens retain 48.75%, AI equity retains 45.5%", () => {
    expect(retainedAfterDiscounts(CRYPTO_MODEL.equity.discountStack.map((d) => d.typical))).toBeCloseTo(0.4875, 5);
    expect(retainedAfterDiscounts(AI_MODEL.equity.discountStack.map((d) => d.typical))).toBeCloseTo(0.455, 5);
  });
});

describe("a token that has not launched is never priced (Dan, 2026-12-26)", () => {
  it("has no discount of its own: a haircut would still put a value on it", () => {
    expect(CRYPTO_MODEL.equity.discountStack.map((d) => d.key)).toEqual(["VESTING", "LIQUIDITY"]);
    expect(CRYPTO_MODEL.equity.unlaunched).toBeDefined();
    expect(AI_MODEL.equity.unlaunched).toBeUndefined();
  });
});

describe("band matrix checks", () => {
  // The Applied AI engineer row exactly as it shipped until 2026-12-20 (and as the source
  // config still has it): Junior with no width, Senior with its midpoint on the top.
  const AS_SHIPPED = row("APPLIED_AI_ENGINEER", [[150, 150, 150], [180, 202.5, 225], [225, 255, 255], [260, 290, 320], [300, 340, 380]]);

  it("catches the two bands that shipped wrong", () => {
    expect(bandMatrixIssues([AS_SHIPPED]).map((i) => [i.seniority, i.problem])).toEqual([
      ["JUNIOR", "no_width"],
      ["SENIOR", "midpoint_at_edge"],
    ]);
  });
  it("the corrected row finishes the same $150K–$255K split the Mid band already used", () => {
    const applied = AI_MODEL.categories.find((c) => c.key === "APPLIED_AI_ENGINEER")!;
    expect(applied.bands.JUNIOR).toEqual({ min: 150_000, mid: 165_000, max: 180_000 });
    expect(applied.bands.MID).toEqual({ min: 180_000, mid: 202_500, max: 225_000 });
    expect(applied.bands.SENIOR).toEqual({ min: 225_000, mid: 240_000, max: 255_000 });
    expect(bandMatrixIssues([applied])).toEqual([]);
  });
  it("flags a midpoint outside its range, at the bottom, or only just inside either end", () => {
    const problems = (junior: [number, number, number]) =>
      bandMatrixIssues([row("X", [junior, [200, 250, 300], [300, 350, 400], [400, 450, 500], [500, 550, 600]])]).map((i) => i.problem);
    expect(problems([100, 160, 150])).toEqual(["midpoint_at_edge"]); // above the top
    expect(problems([100, 90, 150])).toEqual(["midpoint_at_edge"]); // below the bottom
    expect(problems([100, 100, 150])).toEqual(["midpoint_at_edge"]); // on the bottom
    expect(problems([100, 149, 150])).toEqual(["midpoint_at_edge"]); // a hair inside the top
    expect(problems([100, 105, 150])).toEqual([]); // 10% in: allowed
    expect(problems([100, 122, 150])).toEqual([]); // an off-centre cited median: allowed
  });
  it("flags an inverted band as having no width", () => {
    expect(bandMatrixIssues([row("X", [[150, 140, 130], [200, 250, 300], [300, 350, 400], [400, 450, 500], [500, 550, 600]])]).map((i) => i.problem)).toEqual(["no_width"]);
  });
  it("flags a level that pays less than the level below it, on the bottom, midpoint or top", () => {
    const issues = bandMatrixIssues([row("X", [[100, 125, 150], [150, 175, 200], [140, 170, 190], [200, 250, 300], [300, 350, 400]])]);
    expect(issues.map((i) => [i.seniority, i.problem])).toEqual([
      ["SENIOR", "pays_less_than_level_below"],
      ["SENIOR", "pays_less_than_level_below"],
      ["SENIOR", "pays_less_than_level_below"],
    ]);
    expect(issues.map((i) => i.detail)).toEqual(["min 140000 is under MID's 150000", "mid 170000 is under MID's 175000", "max 190000 is under MID's 200000"]);
    // Levels may touch or overlap; only paying less is an error.
    expect(bandMatrixIssues([row("X", [[100, 125, 150], [100, 150, 200], [150, 200, 250], [200, 250, 300], [200, 300, 400]])])).toEqual([]);
  });
});
