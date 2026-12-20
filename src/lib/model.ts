/**
 * Up Top compensation MODEL — assumptions, not observations. The formula and every
 * multiplier here are labelled as such in the UI. Numbers live in src/data/*-model.ts;
 * this file only does arithmetic on them.
 */
import { SENIORITY_ORDER, type Band, type LevelTier, type Multiplier, type RoleCategory, type ScarcityPremium, type Seniority } from "@/data/model-types";

export function levelTierForScore(score: number, tiers: LevelTier[]): LevelTier {
  return tiers.find((t) => score >= t.minScore && score <= t.maxScore) ?? tiers[0];
}

export interface CalcInput {
  band: Band;
  score: number;
  tiers: LevelTier[];
  geo: Multiplier;
  stage: Multiplier;
  scarcity: ScarcityPremium[];
}

export interface CalcResult {
  baseMid: number;
  tier: LevelTier;
  geo: number;
  stage: number;
  scarcity: number;
  adjustedBase: number;
}

/** Adjusted Base = Base Band midpoint × level × geo × stage × Π scarcity (Up Top model). */
export function adjustedBase(i: CalcInput): CalcResult {
  const tier = levelTierForScore(i.score, i.tiers);
  const scarcity = i.scarcity.reduce((acc, s) => acc * s.multiplier, 1);
  const result = i.band.mid * tier.multiplier * i.geo.value * i.stage.value * scarcity;
  return { baseMid: i.band.mid, tier, geo: i.geo.value, stage: i.stage.value, scarcity, adjustedBase: Math.round(result) };
}

/** Retained share after a stack of haircuts expressed as discount fractions (0.7 discount → 0.3 retained). */
export function retainedAfterDiscounts(discounts: number[]): number {
  return discounts.reduce((acc, d) => acc * (1 - d), 1);
}

/**
 * A midpoint closer than this share of the band's width to either end counts as sitting on
 * the edge. Every band in both models sits between 0.45 and 0.55; the one this was written
 * for sat at 1.0 (midpoint equal to the top).
 */
export const MIDPOINT_EDGE_MARGIN = 0.1;

export type BandProblem = "no_width" | "midpoint_at_edge" | "pays_less_than_level_below";

export interface BandIssue {
  category: string;
  seniority: Seniority;
  problem: BandProblem;
  detail: string;
}

/**
 * Structural checks on a band matrix. They say nothing about whether a figure is the right
 * market number — only that each band is a real range, that its midpoint is inside it and
 * off the edges, and that no level pays less than the level below it. An empty list means
 * the matrix is well-formed.
 */
export function bandMatrixIssues(categories: Pick<RoleCategory, "key" | "bands">[]): BandIssue[] {
  const issues: BandIssue[] = [];
  for (const c of categories) {
    SENIORITY_ORDER.forEach((seniority, i) => {
      const b: Band = c.bands[seniority];
      const add = (problem: BandProblem, detail: string) => issues.push({ category: c.key, seniority, problem, detail });
      const width = b.max - b.min;
      if (!(width > 0)) {
        add("no_width", `${b.min}–${b.max} is not a range: the top is not above the bottom`);
      } else {
        const position = (b.mid - b.min) / width;
        if (!(position >= MIDPOINT_EDGE_MARGIN && position <= 1 - MIDPOINT_EDGE_MARGIN)) {
          add("midpoint_at_edge", `midpoint ${b.mid} is outside or at the edge of ${b.min}–${b.max}`);
        }
      }
      if (i === 0) return;
      const below = c.bands[SENIORITY_ORDER[i - 1]];
      for (const part of ["min", "mid", "max"] as const) {
        if (b[part] < below[part]) add("pays_less_than_level_below", `${part} ${b[part]} is under ${SENIORITY_ORDER[i - 1]}'s ${below[part]}`);
      }
    });
  }
  return issues;
}
