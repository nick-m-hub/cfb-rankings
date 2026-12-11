// PSI: résumé (our SOR) and power (median of a rating panel) blended into one index, with deterministic
// tiebreaks. Pure.
//
// PSI = w_r · résumé z + w_p · power z (higher is better). Rank-average and ESPN modes were dropped 2026-12-08 (Nick):
// ranks throw away how far apart teams are, and ESPN's formulas aren't published.
// Ties: better (lower) SOR value, then head-to-head if they played, then lower CFBD team id.

import type { CGame } from "../../coefficient/engine";
import { PANEL_MODELS, type PanelModel, type PsiConfig } from "./config";
import { openSrs } from "./open-srs";
import { powerScores, type PowerTeam } from "./power";
import { benchmarkWinProbs, sorScore, sorValue, type ScheduleGame, type Site } from "./sor";
import { zScores } from "./stats";

export interface PsiGameRow {
  week: number;
  opponent: number;
  site: Site;
  pointsFor: number;
  pointsAgainst: number;
  outcome: "W" | "L" | "T";
  /** Opponent rating used for SOR (power_pts, or the FCS node). */
  opponentRating: number;
  opponentFbs: boolean;
  /** The benchmark team's chance to win this game. */
  benchmarkWin: number;
}

export interface PsiRow {
  teamId: number;
  wins: number;
  losses: number;
  ties: number;
  power: PowerTeam;
  powerRank: number | null;
  /** P(benchmark wins ≥ this team's wins); lower is better. */
  sor: number | null;
  resumeZ: number | null;
  resumeRank: number | null;
  /** Each panel model's rank (models in use only). */
  modelRanks: Partial<Record<PanelModel, number>>;
  /** The index (null = not rated: no games, or no power score). */
  psi: number | null;
  /** 1-based PSI order among rated teams. */
  rank: number | null;
}

export interface PsiInput {
  /** Completed regular-season games counted (already cut to the selected week). */
  games: readonly CGame[];
  fbsIds: readonly number[];
  /** Raw CFBD ratings for the selected week, per panel model (FBS teams; higher is better). */
  ratings: ReadonlyMap<PanelModel, ReadonlyMap<number, number>>;
  cfbdIds: ReadonlyMap<number, number | null>;
  config: PsiConfig;
}

export interface PsiResult {
  /** Rated teams in PSI order, then unrated FBS teams. */
  rows: PsiRow[];
  /** Panel models used for this snapshot. */
  models: PanelModel[];
  /** Panel models checked but without data this week. */
  unavailable: PanelModel[];
  hfa: number;
  fcsRating: number | null;
  /** R_bench, in points. */
  benchmark: number | null;
  /** Teams with a power score from fewer models than are in use. */
  partialPower: number[];
  /** Per-team game detail for the drill-down. */
  games: Map<number, PsiGameRow[]>;
  /** PSI order comparator (rated teams). */
  compare: (a: number, b: number) => number;
}

const EPS = 1e-9;

/** Net head-to-head wins of a over b in `games`. */
function headToHead(games: readonly CGame[]): (a: number, b: number) => number {
  const net = new Map<string, number>();
  for (const g of games) {
    if (g.hp === g.ap) continue;
    const [w, l] = g.hp > g.ap ? [g.h, g.a] : [g.a, g.h];
    net.set(`${w}:${l}`, (net.get(`${w}:${l}`) ?? 0) + 1);
    net.set(`${l}:${w}`, (net.get(`${l}:${w}`) ?? 0) - 1);
  }
  return (a, b) => net.get(`${a}:${b}`) ?? 0;
}

export function computePsi(input: PsiInput): PsiResult {
  const { games, fbsIds, config } = input;
  const fbs = new Set(fbsIds);
  const srs = openSrs(games, fbs, { marginCap: config.marginCap, ridge: config.ridge });

  const ratings = new Map(input.ratings);
  ratings.set("Open SRS", srs.ratings);
  const panel = PANEL_MODELS.filter((m) => config.models.includes(m));
  const power = powerScores(fbsIds, ratings, panel, srs.ratings, config.minModels);
  const unavailable = panel.filter((m) => !power.models.includes(m));

  const powerPts = [...power.teams].filter(([, t]) => t.powerPts !== null).sort((a, b) => b[1].powerPts! - a[1].powerPts! || a[0] - b[0]);
  const benchmark = powerPts.length >= config.benchmarkRank ? powerPts[config.benchmarkRank - 1][1].powerPts! : null;

  // Records and schedules.
  const rec = new Map(fbsIds.map((id) => [id, { wins: 0, losses: 0, ties: 0 }]));
  const schedules = new Map<number, PsiGameRow[]>();
  const oppRating = (id: number) => power.teams.get(id)?.powerPts ?? srs.ratings.get(id) ?? (fbs.has(id) ? null : srs.fcs);
  for (const g of games) {
    for (const [team, opp, pf, pa, home] of [
      [g.h, g.a, g.hp, g.ap, true],
      [g.a, g.h, g.ap, g.hp, false],
    ] as const) {
      const r = rec.get(team);
      if (!r) continue;
      const outcome = pf > pa ? "W" : pf < pa ? "L" : "T";
      if (outcome === "W") r.wins++;
      else if (outcome === "L") r.losses++;
      else r.ties++;
      const list = schedules.get(team) ?? [];
      list.push({
        week: g.w,
        opponent: opp,
        site: g.n ? "neutral" : home ? "home" : "away",
        pointsFor: pf,
        pointsAgainst: pa,
        outcome,
        opponentRating: oppRating(opp) ?? NaN,
        opponentFbs: fbs.has(opp),
        benchmarkWin: NaN,
      });
      schedules.set(team, list);
    }
  }

  for (const list of schedules.values()) list.sort((a, b) => a.week - b.week);

  // SOR, then résumé z of −log10(SOR).
  const sor = new Map<number, number>();
  if (benchmark !== null) {
    for (const [id, list] of schedules) {
      if (list.some((x) => !Number.isFinite(x.opponentRating))) continue;
      const schedule: ScheduleGame[] = list.map((x) => ({ opponent: x.opponentRating, site: x.site }));
      sor.set(id, sorValue(schedule, rec.get(id)!.wins, benchmark, srs.hfa, config.sorSd));
      // Per-game benchmark chances, for the drill-down.
      benchmarkWinProbs(schedule, benchmark, srs.hfa, config.sorSd).forEach((p, i) => (list[i].benchmarkWin = p));
    }
  }
  const resumeZ = zScores(new Map([...sor].map(([id, v]) => [id, sorScore(v)])));

  const cfbdOf = (id: number) => input.cfbdIds.get(id) ?? id;
  const byCfbd = (a: number, b: number) => cfbdOf(a) - cfbdOf(b);
  const rankMap = (m: ReadonlyMap<number, number>) => {
    const ids = [...m.keys()].sort((a, b) => m.get(b)! - m.get(a)! || byCfbd(a, b));
    return new Map(ids.map((id, i) => [id, i + 1]));
  };
  const resumeRank = rankMap(resumeZ);
  const powerZ = new Map([...power.teams].filter(([, t]) => t.powerZ !== null).map(([id, t]) => [id, t.powerZ!]));
  const powerRank = rankMap(powerZ);

  const wr = config.resumeWeight;
  const psi = new Map<number, number>();
  for (const id of fbsIds) {
    const r = resumeZ.get(id);
    const p = powerZ.get(id);
    if (r !== undefined && p !== undefined) psi.set(id, wr * r + (1 - wr) * p);
  }

  const h2h = headToHead(games);
  const compare = (a: number, b: number) => {
    const d = psi.get(a)! - psi.get(b)!;
    if (Math.abs(d) > EPS) return -d;
    const s = (sor.get(a) ?? 1) - (sor.get(b) ?? 1);
    if (Math.abs(s) > 1e-12) return s;
    const hh = h2h(a, b);
    if (hh !== 0) return -hh;
    return byCfbd(a, b);
  };
  const rated = [...psi.keys()].sort(compare);
  const order = new Map(rated.map((id, i) => [id, i + 1]));
  const unrated = fbsIds.filter((id) => !psi.has(id)).sort(byCfbd);

  const rows: PsiRow[] = [...rated, ...unrated].map((teamId) => {
    const t = power.teams.get(teamId)!;
    const modelRanks: Partial<Record<PanelModel, number>> = {};
    for (const m of power.models) {
      const r = power.ranks.get(m)!.get(teamId);
      if (r !== undefined) modelRanks[m] = r;
    }
    return {
      teamId,
      ...rec.get(teamId)!,
      power: t,
      powerRank: powerRank.get(teamId) ?? null,
      sor: sor.get(teamId) ?? null,
      resumeZ: resumeZ.get(teamId) ?? null,
      resumeRank: resumeRank.get(teamId) ?? null,
      modelRanks,
      psi: psi.get(teamId) ?? null,
      rank: order.get(teamId) ?? null,
    };
  });

  return {
    rows,
    models: power.models,
    unavailable,
    hfa: srs.hfa,
    fcsRating: srs.fcs,
    benchmark,
    partialPower: rows.filter((r) => r.power.powerZ !== null && r.power.missing.length > 0).map((r) => r.teamId),
    games: schedules,
    compare,
  };
}
