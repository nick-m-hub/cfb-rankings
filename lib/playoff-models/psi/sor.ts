// PSI résumé score: our own Strength of Record. Wins and losses only (margin never enters); opponent strength
// comes from power_pts. Pure.
//
// For each game, p = Φ((R_bench − R_opp + site_adj) / sd) is the chance a benchmark team (the 24th-best FBS
// power_pts, `benchmarkRank`) would have won it at the same site (site_adj = +HFA when the team was home, −HFA away, 0 neutral).
// SOR value = P(benchmark wins ≥ the team's actual wins) over that schedule (Poisson-binomial). Lower = more
// impressive.

import { SOR_FLOOR } from "./config";
import { normalCdf, poissonBinomial } from "./stats";

export type Site = "home" | "away" | "neutral";

export interface ScheduleGame {
  /** Opponent rating in points (power_pts; FCS opponents use the Open SRS FCS node). */
  opponent: number;
  site: Site;
}

export const siteAdjustment = (site: Site, hfa: number) => (site === "home" ? hfa : site === "away" ? -hfa : 0);

/** The benchmark team's chance to win each game. */
export function benchmarkWinProbs(schedule: readonly ScheduleGame[], benchmark: number, hfa: number, sdPoints: number): number[] {
  return schedule.map((g) => normalCdf((benchmark - g.opponent + siteAdjustment(g.site, hfa)) / sdPoints));
}

/** P(at least `wins` successes) for independent trials with chances `ps`. */
export function atLeast(ps: readonly number[], wins: number): number {
  const dist = poissonBinomial(ps);
  let s = 0;
  for (let k = Math.max(0, wins); k < dist.length; k++) s += dist[k];
  return Math.min(1, s);
}

export function sorValue(schedule: readonly ScheduleGame[], wins: number, benchmark: number, hfa: number, sdPoints: number): number {
  return atLeast(benchmarkWinProbs(schedule, benchmark, hfa, sdPoints), wins);
}

/** The résumé score before z-scoring: −log10 of the SOR value, clamped at SOR_FLOOR. */
export const sorScore = (sor: number) => -Math.log10(Math.max(sor, SOR_FLOOR));
