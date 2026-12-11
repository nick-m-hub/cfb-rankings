// FCS Selection Playoff: the committee order (average rank across a four-metric panel) and at-large eligibility.
// Pure. Spec: docs/fcs_spec.md.
//
// Panel (all from this season's games only, like the FCS committee's metrics):
//   résumé       our Resume Model score (stored)                      — results  (stands in for KPI)
//   SOR          P(24th-best team wins ≥ as many games), Open SRS ratings — results  (ESPN's results metric)
//   Open SRS     least squares on capped margins (Massey's method)     — predictive (Massey)
//   best (no prior) our Best-Team Model with the prior off (stored rank) — predictive (ESPN FPI)
// Each metric is ranked across FBS (ties share the better rank). Committee score = w · mean(results ranks) +
// (1 − w) · mean(predictive ranks); lower is better. Ties: more FBS wins, then head-to-head, then lower CFBD id.

import type { CGame } from "../../coefficient/engine";
import { openSrs } from "../psi/open-srs";
import { sorScore, sorValue, type ScheduleGame } from "../psi/sor";
import { METRIC_KIND, METRICS, SEASON_GAMES, type FcsConfig, type Metric } from "./config";

export interface FcsRow {
  teamId: number;
  wins: number;
  losses: number;
  ties: number;
  /** Wins over FBS teams (the only wins that count toward eligibility). */
  fbsWins: number;
  fcsWins: number;
  /** Rank per metric (missing when the team has no value). */
  ranks: Partial<Record<Metric, number>>;
  /** Weighted average rank; null = not rated (no games, or a metric missing). */
  score: number | null;
  /** 1-based committee order among rated teams. */
  rank: number | null;
}

export interface FcsPanelInput {
  /** Completed regular-season games counted (already cut to the selected week). */
  games: readonly CGame[];
  fbsIds: readonly number[];
  /** Resume Model score per FBS team (higher is better). */
  resume: ReadonlyMap<number, number>;
  /** Best-Team Model results-only rank per FBS team (1 = best). */
  bestNoPriorRank: ReadonlyMap<number, number>;
  cfbdIds: ReadonlyMap<number, number | null>;
  config: FcsConfig;
}

export interface FcsPanel {
  /** Rated teams in committee order, then unrated FBS teams. */
  rows: FcsRow[];
  /** Open SRS rating per FBS team, home field and the pooled FCS node (shown in the methodology note). */
  srs: { ratings: Map<number, number>; hfa: number; fcs: number | null };
  /** SOR benchmark rating (Open SRS points). */
  benchmark: number | null;
}

const EPS = 1e-9;

/** Competition ranks ("1224"), higher value = better. */
export function rankValues(values: ReadonlyMap<number, number>): Map<number, number> {
  const sorted = [...values].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const out = new Map<number, number>();
  sorted.forEach(([id, v], i) => {
    const prev = sorted[i - 1];
    out.set(id, prev && Math.abs(prev[1] - v) < EPS ? out.get(prev[0])! : i + 1);
  });
  return out;
}

/** Net head-to-head wins of a over b. */
export function headToHead(games: readonly CGame[]): (a: number, b: number) => number {
  const net = new Map<string, number>();
  for (const g of games) {
    if (g.hp === g.ap) continue;
    const [w, l] = g.hp > g.ap ? [g.h, g.a] : [g.a, g.h];
    net.set(`${w}:${l}`, (net.get(`${w}:${l}`) ?? 0) + 1);
    net.set(`${l}:${w}`, (net.get(`${l}:${w}`) ?? 0) - 1);
  }
  return (a, b) => net.get(`${a}:${b}`) ?? 0;
}

export function computePanel(input: FcsPanelInput): FcsPanel {
  const { games, fbsIds, config } = input;
  const fbs = new Set(fbsIds);
  const srs = openSrs(games, fbs, { marginCap: config.marginCap, ridge: config.ridge });

  const rec = new Map(fbsIds.map((id) => [id, { wins: 0, losses: 0, ties: 0, fbsWins: 0, fcsWins: 0 }]));
  const schedules = new Map<number, ScheduleGame[]>();
  for (const g of games) {
    for (const [team, opp, pf, pa, home] of [
      [g.h, g.a, g.hp, g.ap, true],
      [g.a, g.h, g.ap, g.hp, false],
    ] as const) {
      const r = rec.get(team);
      if (!r) continue;
      if (pf > pa) {
        r.wins++;
        if (fbs.has(opp)) r.fbsWins++;
        else r.fcsWins++;
      } else if (pf < pa) r.losses++;
      else r.ties++;
      const oppRating = fbs.has(opp) ? srs.ratings.get(opp) : (srs.fcs ?? undefined);
      const list = schedules.get(team) ?? [];
      list.push({ opponent: oppRating ?? NaN, site: g.n ? "neutral" : home ? "home" : "away" });
      schedules.set(team, list);
    }
  }

  const byRating = [...srs.ratings.values()].sort((a, b) => b - a);
  const benchmark = byRating.length >= config.benchmarkRank ? byRating[config.benchmarkRank - 1] : null;
  const sor = new Map<number, number>();
  if (benchmark !== null) {
    for (const [id, schedule] of schedules) {
      if (schedule.some((x) => !Number.isFinite(x.opponent))) continue;
      sor.set(id, sorScore(sorValue(schedule, rec.get(id)!.wins, benchmark, srs.hfa, config.sorSd)));
    }
  }

  const onlyFbs = (m: ReadonlyMap<number, number>) => new Map([...m].filter(([id]) => fbs.has(id) && schedules.has(id)));
  const bestValue = new Map([...input.bestNoPriorRank].map(([id, r]) => [id, -r]));
  const ranks: Record<Metric, Map<number, number>> = {
    resume: rankValues(onlyFbs(input.resume)),
    sor: rankValues(onlyFbs(sor)),
    massey: rankValues(onlyFbs(srs.ratings)),
    bestNoPrior: rankValues(onlyFbs(bestValue)),
  };

  const w = config.resultsWeight;
  const score = new Map<number, number>();
  for (const id of fbsIds) {
    const r = METRICS.map((m) => ranks[m].get(id));
    if (r.some((x) => x === undefined)) continue;
    const mean = (kind: "results" | "predictive") => {
      const xs = METRICS.filter((m) => METRIC_KIND[m] === kind).map((m) => ranks[m].get(id)!);
      return xs.reduce((s, x) => s + x, 0) / xs.length;
    };
    score.set(id, w * mean("results") + (1 - w) * mean("predictive"));
  }

  const h2h = headToHead(games);
  const cfbdOf = (id: number) => input.cfbdIds.get(id) ?? id;
  const compare = (a: number, b: number) => {
    const d = score.get(a)! - score.get(b)!;
    if (Math.abs(d) > EPS) return d;
    const wins = rec.get(b)!.fbsWins - rec.get(a)!.fbsWins;
    if (wins !== 0) return wins;
    const hh = h2h(a, b);
    if (hh !== 0) return -hh;
    return cfbdOf(a) - cfbdOf(b);
  };
  const rated = [...score.keys()].sort(compare);
  const order = new Map(rated.map((id, i) => [id, i + 1]));
  const unrated = fbsIds.filter((id) => !score.has(id)).sort((a, b) => cfbdOf(a) - cfbdOf(b));

  const rows: FcsRow[] = [...rated, ...unrated].map((teamId) => {
    const teamRanks: Partial<Record<Metric, number>> = {};
    for (const m of METRICS) {
      const r = ranks[m].get(teamId);
      if (r !== undefined) teamRanks[m] = r;
    }
    return { teamId, ...rec.get(teamId)!, ranks: teamRanks, score: score.get(teamId) ?? null, rank: order.get(teamId) ?? null };
  });
  return { rows, srs: { ratings: srs.ratings, hfa: srs.hfa, fcs: srs.fcs }, benchmark };
}

/**
 * FBS wins needed for an at-large bid. At the end of the regular season it's the minimum itself; before then it's
 * prorated to the games a team has played ("on pace for 7 FBS wins in 12 games"), so in-season snapshots aren't empty.
 * A team that has played its 12 games needs the full minimum either way.
 */
export function winsNeeded(minWins: number, gamesPlayed: number, seasonComplete: boolean): number {
  if (seasonComplete) return minWins;
  return (minWins * Math.min(gamesPlayed, SEASON_GAMES)) / SEASON_GAMES;
}

export type Eligibility = "eligible" | "fallback" | "ineligible";

/** Eligible = meets the minimum; fallback = one win short (used only if the eligible pool can't fill the field). */
export function eligibility(row: Pick<FcsRow, "wins" | "losses" | "ties" | "fbsWins">, minWins: number, seasonComplete: boolean): Eligibility {
  const games = row.wins + row.losses + row.ties;
  if (row.fbsWins + EPS >= winsNeeded(minWins, games, seasonComplete)) return "eligible";
  if (row.fbsWins + EPS >= winsNeeded(minWins - 1, games, seasonComplete)) return "fallback";
  return "ineligible";
}
