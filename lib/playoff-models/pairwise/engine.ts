// Pairwise ranking: compare every pair of FBS teams on four criteria, rank by comparisons won. Pure, runs in the
// browser (136 teams ≈ 9,200 comparisons, a few ms). Spec: docs/pairwise_spec.md.
//
// Per pair (A, B), points:
// - Rating: ratingPoints to the higher résumé score.
// - Head-to-head: h2hPoints per win in games between them (a scoreboard tie gives half to each). Site and margin
//   never count.
// - Common opponents: commonPoints to the better win % in all games against opponents both have played (FCS
//   opponents included, each its own team; an opponent played twice counts twice; A-vs-B games excluded). Needs at
//   least minCommon common opponents; equal win % gives nobody the point.
// - Quality record: qualityPoints to the better win % against the top-N FBS teams by résumé score, A and B
//   excluded. Both teams need at least minQuality such decided games.
// More points wins; equal points are a tied comparison, worth half a win to each (2026-12-11, Nick: no résumé
// tiebreak inside a comparison). Scoreboard ties are skipped in every win %.
//
// Rank = comparisons won (halves from ties). Two teams level on that: their own comparison decides. Otherwise, or
// if that comparison is itself a tie, rating order (comparisons aren't transitive, so a level group can be a cycle).
// This is the only place the rating breaks a tie.

import type { CGame } from "../../coefficient/engine";
import { QUALITY_REFERENCE_FBS, type PairwiseConfig } from "./config";

export interface Record2 {
  wins: number;
  losses: number;
}

interface Result {
  opponent: number;
  /** 1 win, 0.5 scoreboard tie, 0 loss. */
  result: number;
}

export interface PairwiseInput {
  /** Regular-season games through the selected week (FCS opponents included). */
  games: readonly CGame[];
  fbsIds: readonly number[];
  /** Résumé score per FBS team (higher is better). Teams without one rank below every rated team. */
  rating: ReadonlyMap<number, number>;
  config: PairwiseConfig;
}

export interface SidePoints {
  rating: number;
  h2h: number;
  common: number;
  quality: number;
  total: number;
}

export interface Comparison {
  /** Always the two teams in the order asked. */
  a: number;
  b: number;
  /** Null when the points are equal (a tied comparison: half a win each). */
  winner: number | null;
  points: [SidePoints, SidePoints];
  /** The outcome (win, tie or loss) would differ without head-to-head points. */
  h2hDecided: boolean;
  /** Head-to-head games: wins for a, wins for b, ties. */
  h2h: [number, number, number];
  /** Common opponents and each team's record against them (records also shown below the minimum). */
  common: { opponents: number; records: [Record2, Record2]; counted: boolean };
  /** Records against quality opponents other than a and b. */
  quality: [Record2, Record2];
}

export interface PairwiseRow {
  teamId: number;
  rank: number;
  /** False when a contender pool is set and the team is outside it (no comparisons; ranked below it by rating). */
  inPool: boolean;
  /** Comparisons won and lost, a tied comparison counting half to each (won + lost = pool size − 1; 0 outside it). */
  won: number;
  lost: number;
  /** Tied comparisons (already counted as halves in won and lost). */
  tied: number;
  rating: number | null;
  ratingRank: number | null;
  record: Record2 & { ties: number };
  /** Record against all quality opponents (the team itself is never one of its own). */
  quality: Record2;
  /** Comparison wins gained and lost because of head-to-head (a tie counts half). */
  h2hWon: number;
  h2hLost: number;
}

export interface PairwiseResult {
  /** Ranked best first. */
  rows: PairwiseRow[];
  /** Quality opponents (top N by rating this season). */
  quality: Set<number>;
  qualityN: number;
  /** Teams compared (every FBS team, or the top poolN by rating). */
  poolSize: number;
  /** Compare any two FBS teams (memoized). */
  compare: (a: number, b: number) => Comparison;
}

const pct = (r: Record2) => r.wins / (r.wins + r.losses);
const decided = (r: Record2) => r.wins + r.losses > 0;

function addResult(rec: Record2, result: number) {
  if (result === 1) rec.wins++;
  else if (result === 0) rec.losses++;
}

/** Number of quality opponents for a season with `fbsCount` FBS teams. */
export function qualityCount(qualityN: number, fbsCount: number): number {
  return Math.max(1, Math.round((qualityN * fbsCount) / QUALITY_REFERENCE_FBS));
}

export function computePairwise(input: PairwiseInput): PairwiseResult {
  const { config } = input;
  const fbs = [...input.fbsIds];
  const ratingOf = (id: number) => input.rating.get(id) ?? -Infinity;
  const byRating = (x: number, y: number) => ratingOf(y) - ratingOf(x) || x - y;

  const results = new Map<number, Result[]>();
  const push = (team: number, r: Result) => {
    const list = results.get(team);
    if (list) list.push(r);
    else results.set(team, [r]);
  };
  for (const g of input.games) {
    const home = g.hp > g.ap ? 1 : g.hp < g.ap ? 0 : 0.5;
    push(g.h, { opponent: g.a, result: home });
    push(g.a, { opponent: g.h, result: 1 - home });
  }
  const gamesOf = (id: number) => results.get(id) ?? [];

  const rated = fbs.filter((id) => input.rating.has(id)).sort(byRating);
  const qualityN = qualityCount(config.qualityN, fbs.length);
  const quality = new Set(rated.slice(0, qualityN));
  const ratingRank = new Map(rated.map((id, i) => [id, i + 1]));

  /** Record against quality opponents, leaving out `except`. */
  const qualityRecord = (team: number, except: number): Record2 => {
    const r = { wins: 0, losses: 0 };
    for (const g of gamesOf(team)) if (quality.has(g.opponent) && g.opponent !== except) addResult(r, g.result);
    return r;
  };

  const raw = (a: number, b: number): Comparison => {
    const ga = gamesOf(a);
    const gb = gamesOf(b);
    const pa: SidePoints = { rating: 0, h2h: 0, common: 0, quality: 0, total: 0 };
    const pb: SidePoints = { rating: 0, h2h: 0, common: 0, quality: 0, total: 0 };

    if (ratingOf(a) !== ratingOf(b)) (byRating(a, b) < 0 ? pa : pb).rating = config.ratingPoints;

    const h2h: [number, number, number] = [0, 0, 0];
    for (const g of ga) {
      if (g.opponent !== b) continue;
      if (g.result === 1) h2h[0]++;
      else if (g.result === 0) h2h[1]++;
      else h2h[2]++;
    }
    pa.h2h = (h2h[0] + h2h[2] / 2) * config.h2hPoints;
    pb.h2h = (h2h[1] + h2h[2] / 2) * config.h2hPoints;

    const oppA = new Set(ga.map((g) => g.opponent).filter((o) => o !== b));
    const common = new Set(gb.map((g) => g.opponent).filter((o) => o !== a && oppA.has(o)));
    const ra = { wins: 0, losses: 0 };
    const rb = { wins: 0, losses: 0 };
    for (const g of ga) if (common.has(g.opponent)) addResult(ra, g.result);
    for (const g of gb) if (common.has(g.opponent)) addResult(rb, g.result);
    const counted = common.size >= config.minCommon && decided(ra) && decided(rb);
    if (counted && pct(ra) !== pct(rb)) (pct(ra) > pct(rb) ? pa : pb).common = config.commonPoints;

    const qa = qualityRecord(a, b);
    const qb = qualityRecord(b, a);
    const games = (r: Record2) => r.wins + r.losses;
    const enough = games(qa) >= config.minQuality && games(qb) >= config.minQuality && decided(qa) && decided(qb);
    if (enough && pct(qa) !== pct(qb)) (pct(qa) > pct(qb) ? pa : pb).quality = config.qualityPoints;

    const total = (p: SidePoints) => p.rating + p.h2h + p.common + p.quality;
    pa.total = total(pa);
    pb.total = total(pb);
    const pick = (x: number, y: number) => (x > y ? a : x < y ? b : null);
    const winner = pick(pa.total, pb.total);
    const withoutH2h = pick(pa.total - pa.h2h, pb.total - pb.h2h);
    return {
      a,
      b,
      winner,
      points: [pa, pb],
      h2hDecided: winner !== withoutH2h,
      h2h,
      common: { opponents: common.size, records: [ra, rb], counted },
      quality: [qa, qb],
    };
  };

  const memo = new Map<string, Comparison>();
  const compare = (a: number, b: number): Comparison => {
    const [lo, hi] = a < b ? [a, b] : [b, a];
    const key = `${lo}:${hi}`;
    let c = memo.get(key);
    if (!c) {
      c = raw(lo, hi);
      memo.set(key, c);
    }
    if (c.a === a) return c;
    return { ...c, a, b, points: [c.points[1], c.points[0]], h2h: [c.h2h[1], c.h2h[0], c.h2h[2]], common: { ...c.common, records: [c.common.records[1], c.common.records[0]] }, quality: [c.quality[1], c.quality[0]] };
  };

  const won = new Map(fbs.map((id) => [id, 0]));
  const tied = new Map(fbs.map((id) => [id, 0]));
  const h2hWon = new Map(fbs.map((id) => [id, 0]));
  const h2hLost = new Map(fbs.map((id) => [id, 0]));
  const bump = (m: Map<number, number>, id: number, v: number) => m.set(id, m.get(id)! + v);
  /** Team a's share of the comparison: 1 win, ½ tie, 0 loss. */
  const share = (winner: number | null, a: number) => (winner === null ? 0.5 : winner === a ? 1 : 0);
  // Teams compared: every FBS team, or only the top poolN by rating (the rest rank below them in rating order).
  const pool = config.poolN === null ? fbs : rated.slice(0, qualityCount(config.poolN, fbs.length));
  const inPool = new Set(pool);
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const [a, b] = [pool[i], pool[j]];
      const c = compare(a, b);
      bump(won, a, share(c.winner, a));
      bump(won, b, share(c.winner, b));
      if (c.winner === null) {
        bump(tied, a, 1);
        bump(tied, b, 1);
      }
      if (c.h2hDecided) {
        const [pa, pb] = c.points;
        const without = pa.total - pa.h2h > pb.total - pb.h2h ? a : pa.total - pa.h2h < pb.total - pb.h2h ? b : null;
        for (const t of [a, b]) {
          const gain = share(c.winner, t) - share(without, t);
          if (gain > 0) bump(h2hWon, t, gain);
          else if (gain < 0) bump(h2hLost, t, -gain);
        }
      }
    }
  }

  // Order by comparisons won; a two-team tie goes to their comparison, larger ties to rating.
  const byWon = [...pool].sort((x, y) => won.get(y)! - won.get(x)! || byRating(x, y));
  const order: number[] = [];
  for (let i = 0; i < byWon.length; ) {
    let j = i;
    while (j < byWon.length && won.get(byWon[j]) === won.get(byWon[i])) j++;
    const group = byWon.slice(i, j);
    const c = group.length === 2 ? compare(group[0], group[1]) : null;
    if (c && c.winner !== null) order.push(c.winner, c.winner === group[0] ? group[1] : group[0]);
    else order.push(...group);
    i = j;
  }
  order.push(...fbs.filter((id) => !inPool.has(id)).sort(byRating));

  const rows: PairwiseRow[] = order.map((id, i) => {
    const record = { wins: 0, losses: 0, ties: 0 };
    for (const g of gamesOf(id)) {
      if (g.result === 1) record.wins++;
      else if (g.result === 0) record.losses++;
      else record.ties++;
    }
    return {
      teamId: id,
      rank: i + 1,
      inPool: inPool.has(id),
      won: won.get(id)!,
      lost: inPool.has(id) ? pool.length - 1 - won.get(id)! : 0,
      tied: tied.get(id)!,
      rating: input.rating.get(id) ?? null,
      ratingRank: ratingRank.get(id) ?? null,
      record,
      quality: qualityRecord(id, id),
      h2hWon: h2hWon.get(id)!,
      h2hLost: h2hLost.get(id)!,
    };
  });
  return { rows, quality, qualityN, poolSize: pool.length, compare };
}

/**
 * Three-team cycles (A beats B, B beats C, C beats A) among the top `pool` teams, best-ranked first. Each cycle is
 * listed starting from its best-ranked team.
 */
export function findCycles(result: PairwiseResult, pool: number, max: number): [number, number, number][] {
  const top = result.rows.slice(0, pool).map((r) => r.teamId);
  /** Strict wins only: a tied comparison closes no cycle. */
  const beats = (x: number, y: number) => result.compare(x, y).winner === x;
  const out: { cycle: [number, number, number]; key: number }[] = [];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      for (let k = j + 1; k < top.length; k++) {
        const [a, b, c] = [top[i], top[j], top[k]];
        // Ranked a < b < c, so a usually beats b; a cycle needs a > b > c > a or a > c > b > a.
        if (beats(a, b) && beats(b, c) && beats(c, a)) out.push({ cycle: [a, b, c], key: i + j + k });
        else if (beats(a, c) && beats(c, b) && beats(b, a)) out.push({ cycle: [a, c, b], key: i + j + k });
      }
    }
  }
  // One upset can close many cycles (Oklahoma beat Texas: Texas > every team between them > Oklahoma > Texas), so
  // list each team pair at most once.
  const used = new Set<string>();
  const pairKey = (x: number, y: number) => (x < y ? `${x}:${y}` : `${y}:${x}`);
  const kept: [number, number, number][] = [];
  for (const { cycle } of out.sort((x, y) => x.key - y.key)) {
    const keys = [pairKey(cycle[0], cycle[1]), pairKey(cycle[1], cycle[2]), pairKey(cycle[2], cycle[0])];
    if (keys.some((k) => used.has(k))) continue;
    keys.forEach((k) => used.add(k));
    kept.push(cycle);
    if (kept.length === max) break;
  }
  return kept;
}
