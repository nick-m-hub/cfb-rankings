// Selection Sunday Playoff: the football NET, quadrant records and the team sheet's committee order. Pure.
// Spec: docs/basketball_spec.md.
//
// NET (this season's games only, like basketball's):
//   share · z(Resume Model score) + (1 − share) · z(Open SRS rating), across FBS. The Resume Model is our wins-above-
//   bubble (a stand-in for NET's results-based Team Value Index); Open SRS is opponent- and site-adjusted scoring
//   margin (NET's adjusted net efficiency).
// Quadrants: each decided game by the opponent's NET rank and the site, with basketball's cutoffs scaled to the FBS
//   count; FCS opponents are Q4.
// Committee score: weighted mean of NET rank, the results metrics' mean rank (Résumé, SOR), the predictive metrics'
//   mean rank (Best Team, Open SRS) and the quadrant-score rank; lower is better. Ties: NET rank, then CFBD id.

import type { CGame } from "../../coefficient/engine";
import { competitionRanks, headToHead } from "./util";
import { openSrs } from "../psi/open-srs";
import { sorScore, sorValue, type ScheduleGame, type Site } from "../psi/sor";
import { zScores } from "../psi/stats";
import { D1_TEAMS, METRIC_KIND, METRICS, QUADRANT_CUTOFFS, QUADRANT_POINTS, type BasketballConfig, type Metric } from "./config";

export interface QuadRecord {
  w: number;
  l: number;
}

export interface SheetRow {
  teamId: number;
  wins: number;
  losses: number;
  ties: number;
  net: number | null;
  netRank: number | null;
  /** Rank per team-sheet metric (missing when the team has no value). */
  ranks: Partial<Record<Metric, number>>;
  /** Q1..Q4 records (decided games; FCS opponents are Q4). */
  quadrants: QuadRecord[];
  quadScore: number;
  quadRank: number | null;
  /** Records by site (decided games). */
  road: QuadRecord;
  neutral: QuadRecord;
  /** Weighted mean rank; null = not rated. */
  score: number | null;
  /** 1-based committee order (the seed list) among rated teams. */
  rank: number | null;
}

export interface SheetInput {
  /** Completed regular-season games counted (already cut to the selected week). */
  games: readonly CGame[];
  fbsIds: readonly number[];
  /** Resume Model score per FBS team (higher is better). */
  resume: ReadonlyMap<number, number>;
  /** Best-Team Model rank per FBS team (1 = best). */
  bestRank: ReadonlyMap<number, number>;
  cfbdIds: ReadonlyMap<number, number | null>;
  config: BasketballConfig;
}

export interface TeamSheet {
  /** Rated teams in committee order, then unrated FBS teams. */
  rows: SheetRow[];
  /** Quadrant cutoffs used ([Q1, Q2, Q3] last NET rank by site). */
  cutoffs: Record<Site, [number, number, number]>;
  srs: { hfa: number; fcs: number | null };
}

const EPS = 1e-9;

/** Basketball's NET-rank quadrant cutoffs scaled to `teams` FBS teams. */
export function quadrantCutoffs(teams: number): Record<Site, [number, number, number]> {
  const scale = (xs: readonly number[]) => xs.map((x) => Math.max(1, Math.round((x * teams) / D1_TEAMS))) as [number, number, number];
  return { home: scale(QUADRANT_CUTOFFS.home), neutral: scale(QUADRANT_CUTOFFS.neutral), away: scale(QUADRANT_CUTOFFS.away) };
}

/** Quadrant 1–4 of a game against an opponent with this NET rank (null = FCS, always Q4). */
export function quadrantOf(oppNetRank: number | null, site: Site, cutoffs: Record<Site, [number, number, number]>): 1 | 2 | 3 | 4 {
  if (oppNetRank === null) return 4;
  const [c1, c2, c3] = cutoffs[site];
  return oppNetRank <= c1 ? 1 : oppNetRank <= c2 ? 2 : oppNetRank <= c3 ? 3 : 4;
}

export function quadrantScore(q: readonly QuadRecord[]): number {
  const p = QUADRANT_POINTS;
  return p.q1Win * q[0].w + p.q2Win * q[1].w + p.q3Loss * q[2].l + p.q4Loss * q[3].l;
}

export function computeSheet(input: SheetInput): TeamSheet {
  const { games, fbsIds, config } = input;
  const fbs = new Set(fbsIds);
  const srs = openSrs(games, fbs, { marginCap: config.marginCap, ridge: config.ridge });

  type Entry = { opp: number; site: Site; result: 1 | 0 | -1 };
  const rec = new Map(fbsIds.map((id) => [id, { wins: 0, losses: 0, ties: 0 }]));
  const log = new Map<number, Entry[]>();
  const schedules = new Map<number, ScheduleGame[]>();
  for (const g of games) {
    for (const [team, opp, pf, pa, home] of [
      [g.h, g.a, g.hp, g.ap, true],
      [g.a, g.h, g.ap, g.hp, false],
    ] as const) {
      const r = rec.get(team);
      if (!r) continue;
      const result = pf > pa ? 1 : pf < pa ? -1 : 0;
      if (result === 1) r.wins++;
      else if (result === -1) r.losses++;
      else r.ties++;
      const site: Site = g.n ? "neutral" : home ? "home" : "away";
      (log.get(team) ?? log.set(team, []).get(team)!).push({ opp, site, result });
      const oppRating = fbs.has(opp) ? srs.ratings.get(opp) : (srs.fcs ?? undefined);
      (schedules.get(team) ?? schedules.set(team, []).get(team)!).push({ opponent: oppRating ?? NaN, site });
    }
  }

  const played = (m: ReadonlyMap<number, number>) => new Map([...m].filter(([id]) => fbs.has(id) && log.has(id)));
  const resume = played(input.resume);
  const rating = played(srs.ratings);

  // NET.
  const zr = zScores(new Map([...resume].filter(([id]) => rating.has(id))));
  const zs = zScores(new Map([...rating].filter(([id]) => resume.has(id))));
  const s = config.netResultsShare;
  const net = new Map<number, number>();
  for (const [id, z] of zr) if (zs.has(id)) net.set(id, s * z + (1 - s) * zs.get(id)!);
  const netRank = competitionRanks(net);

  // SOR against the benchmark-th best Open SRS team.
  const byRating = [...rating.values()].sort((a, b) => b - a);
  const benchmark = byRating.length >= config.benchmarkRank ? byRating[config.benchmarkRank - 1] : null;
  const sor = new Map<number, number>();
  if (benchmark !== null) {
    for (const [id, schedule] of schedules) {
      if (!fbs.has(id) || schedule.some((x) => !Number.isFinite(x.opponent))) continue;
      sor.set(id, sorScore(sorValue(schedule, rec.get(id)!.wins, benchmark, srs.hfa, config.sorSd)));
    }
  }
  const ranks: Record<Metric, Map<number, number>> = {
    resume: competitionRanks(resume),
    sor: competitionRanks(sor),
    best: competitionRanks(new Map([...played(input.bestRank)].map(([id, r]) => [id, -r]))),
    srs: competitionRanks(rating),
  };

  // Quadrants by opponent NET rank (opponents without a NET, i.e. FCS teams, are Q4).
  const cutoffs = quadrantCutoffs(net.size);
  const quads = new Map<number, QuadRecord[]>();
  const road = new Map<number, QuadRecord>();
  const neutral = new Map<number, QuadRecord>();
  const quadScores = new Map<number, number>();
  for (const id of fbsIds) {
    const q = [0, 1, 2, 3].map(() => ({ w: 0, l: 0 }));
    const rd = { w: 0, l: 0 };
    const nt = { w: 0, l: 0 };
    for (const e of log.get(id) ?? []) {
      if (e.result === 0) continue;
      const k = e.result === 1 ? "w" : "l";
      q[quadrantOf(fbs.has(e.opp) ? (netRank.get(e.opp) ?? null) : null, e.site, cutoffs) - 1][k]++;
      if (e.site === "away") rd[k]++;
      if (e.site === "neutral") nt[k]++;
    }
    quads.set(id, q);
    road.set(id, rd);
    neutral.set(id, nt);
    if (net.has(id)) quadScores.set(id, quadrantScore(q));
  }
  const quadRank = competitionRanks(quadScores);

  // Committee score.
  const parts: [number, (id: number) => number | undefined][] = [
    [config.netWeight, (id) => netRank.get(id)],
    [config.resultsWeight, (id) => meanRank(ranks, id, "results")],
    [config.predictiveWeight, (id) => meanRank(ranks, id, "predictive")],
    [config.quadrantWeight, (id) => quadRank.get(id)],
  ];
  const total = parts.reduce((t, [w]) => t + Math.max(0, w), 0);
  const score = new Map<number, number>();
  for (const id of net.keys()) {
    let sum = 0;
    let ok = true;
    for (const [w, f] of parts) {
      if (w <= 0) continue;
      const v = f(id);
      if (v === undefined) ok = false;
      else sum += w * v;
    }
    if (ok) score.set(id, total > 0 ? sum / total : netRank.get(id)!);
  }

  const cfbdOf = (id: number) => input.cfbdIds.get(id) ?? id;
  const h2h = headToHead(games);
  const compare = (a: number, b: number) => {
    const d = score.get(a)! - score.get(b)!;
    if (Math.abs(d) > EPS) return d;
    const n = netRank.get(a)! - netRank.get(b)!;
    if (n !== 0) return n;
    const hh = h2h(a, b);
    if (hh !== 0) return -hh;
    return cfbdOf(a) - cfbdOf(b);
  };
  const rated = [...score.keys()].sort(compare);
  const order = new Map(rated.map((id, i) => [id, i + 1]));
  const unrated = fbsIds.filter((id) => !score.has(id)).sort((a, b) => cfbdOf(a) - cfbdOf(b));

  const rows: SheetRow[] = [...rated, ...unrated].map((teamId) => {
    const teamRanks: Partial<Record<Metric, number>> = {};
    for (const m of METRICS) {
      const r = ranks[m].get(teamId);
      if (r !== undefined) teamRanks[m] = r;
    }
    return {
      teamId,
      ...rec.get(teamId)!,
      net: net.get(teamId) ?? null,
      netRank: netRank.get(teamId) ?? null,
      ranks: teamRanks,
      quadrants: quads.get(teamId)!,
      quadScore: quadScores.get(teamId) ?? 0,
      quadRank: quadRank.get(teamId) ?? null,
      road: road.get(teamId)!,
      neutral: neutral.get(teamId)!,
      score: score.get(teamId) ?? null,
      rank: order.get(teamId) ?? null,
    };
  });
  return { rows, cutoffs, srs: { hfa: srs.hfa, fcs: srs.fcs } };
}

function meanRank(ranks: Record<Metric, Map<number, number>>, id: number, kind: "results" | "predictive"): number | undefined {
  const xs = METRICS.filter((m) => METRIC_KIND[m] === kind).map((m) => ranks[m].get(id));
  if (xs.some((x) => x === undefined)) return undefined;
  return (xs as number[]).reduce((s, x) => s + x, 0) / xs.length;
}
