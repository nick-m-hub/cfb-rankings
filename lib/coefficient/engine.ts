// Conference Coefficient Playoff: a what-if where conferences earn playoff bids from a rolling 5-season
// coefficient (UEFA style) instead of a committee. Pure functions over a compact dataset, so the same code
// runs on the server and in the browser (the page's point sliders recompute the field live).
//
// Rules (Nick, 2026-12-03): see /coefficient and lib/coefficient/config.ts for the numbers.
// - Team season points come only from games outside the team's own conference. CFP games score only
//   berth/win points. Postseason counts for the coefficient but never for the field selection, which uses
//   regular-season results (conference title games included).
// - Season Y's coefficient sums Y-5..Y-1 with season Y's membership (realigned teams bring their history);
//   conferences under 8 FBS members are independents. A season score is members' points / member count.
// - "Higher coefficient rank entering that season" uses that season's own coefficient ranking, so seasons
//   are computed in order. Seasons with no earlier data have no ranking and so no upset bonus.
// - Seasons a team played as an independent are scaled to a typical team's non-conference games, both in the
//   independent's own coefficient and when the team later joins a conference.
// - Performance Spots: 12-team by the last counted season's score; 24-team by this season's regular-season
//   non-conference points per member (FBS wins + upset bonus), decided on the field.
// - Independents (no ranking) earn the upset bonus for beating any ranked conference's team; nobody earns it
//   for beating an independent.

import { FORMAT_12, INDEPENDENT_LABEL, SCORING_CONFIG, type FormatConfig, type FormatId, type ScoringConfig } from "./config";

/** A completed game with at least one FBS team. Compact keys: this ships to the browser. */
export interface CGame {
  /** season */
  s: number;
  /** stored week (postseason = last regular week + 1) */
  w: number;
  /** home / away team ids */
  h: number;
  a: number;
  /** home / away points */
  hp: number;
  ap: number;
  /** postseason (bowl or CFP) */
  post?: 1;
  /** CFP round, CFP games only */
  cfp?: string;
  /** neutral site (used by the NPI Playoff; the coefficient ignores site) */
  n?: 1;
}

export interface Dataset {
  /** Seasons with stored games, ascending. */
  seasons: number[];
  /** FBS teams per season: [teamId, conference]. */
  fbs: Record<number, [number, string | null][]>;
  /** Completed games with at least one FBS team, every season. */
  games: CGame[];
}

export interface PointsBreakdown {
  /** Total points. */
  points: number;
  /** Games outside the team's own conference (any opponent, CFP included). */
  ncGames: number;
  fbsWins: number;
  fcsWins: number;
  upsets: number;
  bowlWins: number;
  cfpBerth: boolean;
  cfpWins: number;
}

export type Via =
  | { kind: "conference"; rank: number }
  | { kind: "performance" }
  | { kind: "independent" }
  | { kind: "champions" };

export interface FieldTeam {
  teamId: number;
  seed: number;
  /** Effective conference (null for independents). */
  conference: string | null;
  via: Via;
  champion: boolean;
  wins: number;
  losses: number;
  confWins: number;
  confLosses: number;
  /** 1-based finish within its conference (champion first). Null for independents. */
  finish: number | null;
}

export interface ConferenceRow {
  conference: string;
  rank: number;
  coefficient: number;
  /** Season scores in the window, oldest first. */
  seasons: { season: number; score: number }[];
  members: number;
  /** Bids after the Performance Spot and any independent's take. */
  bids: number;
  performanceSpot: boolean;
  /**
   * This season's regular-season non-conference points per member. Only set when the format's Performance Spots
   * use the current season.
   */
  seasonScore?: number;
  /** True when the best independent took this conference's bid. */
  lostToIndependent: boolean;
  champion: number | null;
  championBy: "title game" | "record" | null;
}

export interface IndependentRow {
  teamId: number;
  coefficient: number;
  seasons: { season: number; raw: number; scaled: number }[];
  qualifies: boolean;
}

export interface Standing {
  teamId: number;
  wins: number;
  losses: number;
  confWins: number;
  confLosses: number;
}

export interface Swap {
  /** The first-round pair that clashed, by seed. */
  pair: [number, number];
  /** Seeds exchanged to fix it (null when no swap could fix it). */
  swapped: [number, number] | null;
}

export interface PlayoffResult {
  season: number;
  /** Seasons summed into the coefficient (may be fewer than `window` near the start of the data). */
  window: number[];
  conferences: ConferenceRow[];
  independents: IndependentRow[];
  format: FormatId;
  /** Number of bye seeds (seeds 1..byes). */
  byes: number;
  /** Conferences that won Performance Spots, best score first (last counted season or this season, by format). */
  performance: { conference: string; score: number }[];
  /** The independent that beat the last bid conference, if any. */
  independentIn: number | null;
  /** Field by seed. */
  field: FieldTeam[];
  firstRound: [FieldTeam, FieldTeam][];
  swaps: Swap[];
  /** Champions Path play-in for the last spot: `a` is the higher-ranked (presumed winner). Null without one. */
  playIn: { a: Standing & { conference: string }; b: Standing & { conference: string } } | null;
  /** Bid-less conference champions in Champions Path order (the pool). */
  championsPath: (Standing & { conference: string })[];
  /** Standings per conference (champion first). */
  standings: Record<string, Standing[]>;
  /** Teams that played in the real CFP that season. */
  actual: number[];
}

// ---------------------------------------------------------------------------------------------
// Membership

export interface Membership {
  /** teamId -> effective conference (null = independent). FBS teams only. */
  conf: Map<number, string | null>;
  /** Effective conference -> members. */
  members: Map<string, number[]>;
  independents: number[];
}

export function membership(fbs: readonly [number, string | null][], minSize: number): Membership {
  const raw = new Map<string, number[]>();
  for (const [id, c] of fbs) {
    if (c === null || c === INDEPENDENT_LABEL) continue;
    const list = raw.get(c) ?? [];
    list.push(id);
    raw.set(c, list);
  }
  const members = new Map([...raw].filter(([, ids]) => ids.length >= minSize));
  const conf = new Map<number, string | null>();
  const independents: number[] = [];
  for (const [id, c] of fbs) {
    const eff = c !== null && members.has(c) ? c : null;
    conf.set(id, eff);
    if (eff === null) independents.push(id);
  }
  return { conf, members, independents };
}

// ---------------------------------------------------------------------------------------------
// Scoring

/**
 * Points for every FBS team in one season. `ranks` is that season's coefficient ranking (conference -> rank,
 * 1 = best); empty when no earlier data exists.
 */
export function scoreSeason(
  games: readonly CGame[],
  m: Membership,
  ranks: ReadonlyMap<string, number>,
  points = SCORING_CONFIG.points,
): Map<number, PointsBreakdown> {
  const out = new Map<number, PointsBreakdown>();
  const get = (id: number) => {
    let b = out.get(id);
    if (!b) {
      b = { points: 0, ncGames: 0, fbsWins: 0, fcsWins: 0, upsets: 0, bowlWins: 0, cfpBerth: false, cfpWins: 0 };
      out.set(id, b);
    }
    return b;
  };
  for (const id of m.conf.keys()) get(id);
  const rankOf = (c: string | null | undefined) => (c ? ranks.get(c) ?? Infinity : Infinity);

  for (const g of games) {
    for (const side of [0, 1] as const) {
      const me = side === 0 ? g.h : g.a;
      const opp = side === 0 ? g.a : g.h;
      if (!m.conf.has(me)) continue; // FCS teams aren't scored
      const myPts = side === 0 ? g.hp : g.ap;
      const oppPts = side === 0 ? g.ap : g.hp;
      const won = myPts > oppPts;
      const b = get(me);
      if (g.cfp) {
        b.ncGames++;
        if (!b.cfpBerth) {
          b.cfpBerth = true;
          b.points += points.cfpBerth;
        }
        if (won) {
          b.cfpWins++;
          b.points += points.cfpWin;
        }
        continue;
      }
      const myConf = m.conf.get(me) ?? null;
      const oppFbs = m.conf.has(opp);
      const oppConf = oppFbs ? m.conf.get(opp) ?? null : undefined;
      if (myConf !== null && myConf === oppConf) continue; // own conference, title game included
      b.ncGames++;
      if (!won) continue;
      if (!oppFbs) {
        b.fcsWins++;
        b.points += points.fcsWin;
        continue;
      }
      b.fbsWins++;
      b.points += points.fbsWin;
      if (oppConf !== null && rankOf(oppConf) < rankOf(myConf)) {
        b.upsets++;
        b.points += points.upsetBonus;
      }
      if (g.post) {
        b.bowlWins++;
        b.points += points.bowlWin;
      }
    }
  }
  return out;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

interface SeasonScore {
  m: Membership;
  points: Map<number, PointsBreakdown>;
  /** Median non-conference games among conference teams (independent scaling target). */
  typicalNc: number;
}

interface Coefficients {
  window: number[];
  conf: Map<string, { coefficient: number; seasons: { season: number; score: number }[] }>;
  ranks: Map<string, number>;
  independents: Map<number, { coefficient: number; seasons: { season: number; raw: number; scaled: number }[] }>;
}

/**
 * Seasons summed into season Y's coefficient, oldest first: the `window` most recent seasons before Y that have
 * data and aren't excluded. An excluded season is skipped and the window reaches back one more season instead.
 */
export function windowSeasons(season: number, available: ReadonlySet<number>, window: number, excluded: readonly number[]): number[] {
  const out: number[] = [];
  const first = Math.min(...available);
  for (let s = season - 1; s >= first && out.length < window; s--) {
    if (available.has(s) && !excluded.includes(s)) out.unshift(s);
  }
  return out;
}

/** A team's points scaled to a typical conference team's number of non-conference games. */
function scaledPoints(h: SeasonScore, id: number): number {
  const b = h.points.get(id);
  return b && b.ncGames > 0 ? (b.points * h.typicalNc) / b.ncGames : 0;
}

/**
 * What a team's season adds to a conference total. A season played as an independent (or in a conference under
 * the minimum size) is scaled like an independent's own coefficient, so a full non-conference schedule doesn't
 * outweigh conference teams' 3-4 non-conference games (Nick, 2026-12-03: Washington State and Oregon State's
 * 2024-25 seasons in a two-team Pac-12 had lifted the 2026 Pac-12 above the ACC and Big 12).
 */
function teamSeasonPoints(h: SeasonScore, id: number): number {
  if (h.m.conf.get(id) === null) return scaledPoints(h, id);
  return h.points.get(id)?.points ?? 0;
}

function coefficientsFor(season: number, m: Membership, history: ReadonlyMap<number, SeasonScore>, config: ScoringConfig): Coefficients {
  const seasons = history.size ? windowSeasons(season, new Set(history.keys()), config.window, config.excludedSeasons) : [];
  const conf = new Map<string, { coefficient: number; seasons: { season: number; score: number }[] }>();
  for (const [c, ids] of m.members) {
    const rows = seasons.map((s) => {
      const h = history.get(s)!;
      const total = ids.reduce((sum, id) => sum + teamSeasonPoints(h, id), 0);
      return { season: s, score: total / ids.length };
    });
    conf.set(c, { coefficient: rows.reduce((a, r) => a + r.score, 0), seasons: rows });
  }
  const ranks = new Map<string, number>();
  if (seasons.length > 0) {
    [...conf.entries()]
      .sort((a, b) => b[1].coefficient - a[1].coefficient || a[0].localeCompare(b[0]))
      .forEach(([c], i) => ranks.set(c, i + 1));
  }
  const independents = new Map<number, { coefficient: number; seasons: { season: number; raw: number; scaled: number }[] }>();
  for (const id of m.independents) {
    const rows = seasons.map((s) => {
      const h = history.get(s)!;
      return { season: s, raw: h.points.get(id)?.points ?? 0, scaled: scaledPoints(h, id) };
    });
    independents.set(id, { coefficient: rows.reduce((a, r) => a + r.scaled, 0), seasons: rows });
  }
  return { window: seasons, conf, ranks, independents };
}

/** Score every season up to and including `through`, in order (each season's upset bonus needs its own ranking). */
export function buildHistory(data: Dataset, through: number, config: ScoringConfig = SCORING_CONFIG) {
  const bySeason = new Map<number, CGame[]>();
  for (const g of data.games) {
    const list = bySeason.get(g.s) ?? [];
    list.push(g);
    bySeason.set(g.s, list);
  }
  const history = new Map<number, SeasonScore>();
  const coefs = new Map<number, Coefficients>();
  for (const s of data.seasons) {
    if (s > through) break;
    const m = membership(data.fbs[s] ?? [], config.minConferenceSize);
    const c = coefficientsFor(s, m, history, config);
    coefs.set(s, c);
    const points = scoreSeason(bySeason.get(s) ?? [], m, c.ranks, config.points);
    const nc: number[] = [];
    for (const [id, b] of points) if (m.conf.get(id) !== null) nc.push(b.ncGames);
    history.set(s, { m, points, typicalNc: median(nc) });
  }
  return { history, coefs, bySeason };
}

// ---------------------------------------------------------------------------------------------
// Standings

/**
 * Conference title games (CFBD has no reliable flag). A conference's full schedule length is the most common
 * number of conference games its members played. The title game is the conference game in its last two
 * conference weeks whose two teams had both already played a full schedule before that week, in a week with at
 * most one other conference game (a make-up); the earlier such week wins, and two candidates in that week means
 * no title game. The quiet-week test matters when some teams play an extra conference game (San José State and
 * North Dakota State played nine Mountain West games in 2026, the last in a busy week 13). This skips make-up games in title week
 * (Cal-USC 2021) and games after it (Army-Navy, played by two AAC members a week after the AAC title game), and
 * finds nothing in a season in progress until somebody plays past a full schedule.
 */
export function titleGames(regular: readonly CGame[], m: Membership): Map<string, CGame> {
  const byConf = new Map<string, CGame[]>();
  for (const g of regular) {
    const c = m.conf.get(g.h);
    if (c && c === m.conf.get(g.a)) {
      const list = byConf.get(c) ?? [];
      list.push(g);
      byConf.set(c, list);
    }
  }
  const out = new Map<string, CGame>();
  for (const [c, games] of byConf) {
    const count = new Map<number, number>();
    for (const g of games) for (const id of [g.h, g.a]) count.set(id, (count.get(id) ?? 0) + 1);
    const freq = new Map<number, number>();
    for (const n of count.values()) freq.set(n, (freq.get(n) ?? 0) + 1);
    const full = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const before = (id: number, w: number) => games.filter((x) => x.w < w && (x.h === id || x.a === id)).length;
    const weeks = [...new Set(games.map((g) => g.w))].sort((a, b) => b - a).slice(0, 2).reverse();
    for (const w of weeks) {
      const inWeek = games.filter((g) => g.w === w);
      if (inWeek.length > 2) continue;
      const cands = inWeek.filter((g) => before(g.h, w) >= full && before(g.a, w) >= full);
      if (cands.length === 1) out.set(c, cands[0]);
      if (cands.length > 0) break;
    }
  }
  return out;
}

const pct = (w: number, l: number) => (w + l === 0 ? 0 : w / (w + l));

/**
 * Regular-season standings per conference, champion first. Order: conference win % (title game excluded),
 * head-to-head when exactly two teams tie, overall win %, then team id for determinism. The champion is the
 * title game winner when there is one, else the top of the standings.
 */
export function standings(regular: readonly CGame[], m: Membership) {
  const ccg = titleGames(regular, m);
  const ccgIds = new Set([...ccg.values()]);
  const rec = new Map<number, Standing>();
  for (const id of m.conf.keys()) rec.set(id, { teamId: id, wins: 0, losses: 0, confWins: 0, confLosses: 0 });
  const h2h = new Map<string, number>(); // "a:b" -> a's wins over b in conference play
  for (const g of regular) {
    if (g.hp === g.ap) continue;
    const winner = g.hp > g.ap ? g.h : g.a;
    const loser = winner === g.h ? g.a : g.h;
    const sameConf = m.conf.get(g.h) != null && m.conf.get(g.h) === m.conf.get(g.a) && !ccgIds.has(g);
    const w = rec.get(winner);
    const l = rec.get(loser);
    if (w) {
      w.wins++;
      if (sameConf) w.confWins++;
    }
    if (l) {
      l.losses++;
      if (sameConf) l.confLosses++;
    }
    if (sameConf) h2h.set(`${winner}:${loser}`, (h2h.get(`${winner}:${loser}`) ?? 0) + 1);
  }
  const out = new Map<string, { order: Standing[]; champion: number; by: "title game" | "record" }>();
  for (const [c, ids] of m.members) {
    const rows = ids.map((id) => rec.get(id)!);
    const confPct = (r: Standing) => pct(r.confWins, r.confLosses);
    const overall = (r: Standing) => pct(r.wins, r.losses);
    const groups = new Map<number, Standing[]>();
    for (const r of rows) {
      const k = confPct(r);
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    const order: Standing[] = [];
    for (const k of [...groups.keys()].sort((a, b) => b - a)) {
      const g = groups.get(k)!;
      g.sort((a, b) => {
        if (g.length === 2) {
          const d = (h2h.get(`${b.teamId}:${a.teamId}`) ?? 0) - (h2h.get(`${a.teamId}:${b.teamId}`) ?? 0);
          if (d !== 0) return d;
        }
        return overall(b) - overall(a) || a.teamId - b.teamId;
      });
      order.push(...g);
    }
    const game = ccg.get(c);
    let champion = order[0].teamId;
    let by: "title game" | "record" = "record";
    if (game && game.hp !== game.ap) {
      champion = game.hp > game.ap ? game.h : game.a;
      by = "title game";
    }
    const champRow = order.find((r) => r.teamId === champion)!;
    out.set(c, { order: [champRow, ...order.filter((r) => r !== champRow)], champion, by });
  }
  return { byConf: out, rec };
}

// ---------------------------------------------------------------------------------------------
// Seeding

/** First-round pairs by seed for a field of `size` with `byes` byes: [byes+1, size], [byes+2, size-1], … */
export function firstRoundPairs(size: number, byes: number): [number, number][] {
  const out: [number, number][] = [];
  for (let hi = byes + 1, lo = size; hi < lo; hi++, lo--) out.push([hi, lo]);
  return out;
}

/**
 * Fix same-conference first-round games. For each clashing pair (in order), swap its lower seed with the
 * nearest seed in the lower half of the first round (9–12 in a 12-team field) that fixes it without creating
 * a new clash; ties in distance go to the higher seed number. `bySeed[seed]` is a team's conference (null never
 * clashes). Returns the reordered seeds (seed -> original seed) and the swaps made.
 */
export function fixClashes(conferences: readonly (string | null)[], byes: number): { order: number[]; swaps: Swap[] } {
  // conferences[i] = conference of seed i+1
  const size = conferences.length;
  const order = conferences.map((_, i) => i + 1); // order[seed-1] = original seed now at that seed
  const confAt = (seed: number) => conferences[order[seed - 1] - 1];
  const pairs = firstRoundPairs(size, byes);
  const opponent = new Map<number, number>();
  for (const [a, b] of pairs) {
    opponent.set(a, b);
    opponent.set(b, a);
  }
  const clash = (seed: number) => {
    const o = opponent.get(seed);
    if (o === undefined) return false;
    const c = confAt(seed);
    return c !== null && c === confAt(o);
  };
  const lower = pairs.map(([, lo]) => lo).sort((a, b) => a - b);
  const swaps: Swap[] = [];
  for (const [hi, lo] of pairs) {
    if (!clash(hi)) continue;
    const candidates = lower
      .filter((s) => s !== lo)
      .sort((a, b) => Math.abs(a - lo) - Math.abs(b - lo) || b - a);
    let done: [number, number] | null = null;
    for (const s of candidates) {
      const swap = () => {
        const t = order[lo - 1];
        order[lo - 1] = order[s - 1];
        order[s - 1] = t;
      };
      swap();
      if (!clash(lo) && !clash(s)) {
        done = [Math.min(lo, s), Math.max(lo, s)];
        break;
      }
      swap(); // undo
    }
    swaps.push({ pair: [hi, lo], swapped: done });
  }
  return { order, swaps };
}

// ---------------------------------------------------------------------------------------------
// The playoff

export function computePlayoff(
  data: Dataset,
  season: number,
  format: FormatConfig = FORMAT_12,
  scoring: ScoringConfig = SCORING_CONFIG,
): PlayoffResult {
  const { history, coefs, bySeason } = buildHistory(data, season, scoring);
  const coef = coefs.get(season);
  const cur = history.get(season);
  if (!coef || !cur) throw new Error(`No data for ${season}`);
  const m = cur.m;
  const games = bySeason.get(season) ?? [];
  const regular = games.filter((g) => !g.post);
  const { byConf } = standings(regular, m);
  const coefOf = (c: string) => coef.conf.get(c)!.coefficient;

  // Bids by rank.
  const ranked = [...coef.ranks.entries()].sort((a, b) => a[1] - b[1]).map(([c]) => c);
  const rankBids = (c: string) => format.bidsByRank[coef.ranks.get(c)! - 1] ?? 0;
  const bids = new Map<string, number>(ranked.map((c) => [c, rankBids(c)]));

  // Best independent vs the last bid conference: beat its coefficient and take its bid.
  const lastBid = ranked[format.bidsByRank.length - 1];
  const bestInd = [...coef.independents.entries()].sort((a, b) => b[1].coefficient - a[1].coefficient || a[0] - b[0])[0];
  let independentIn: number | null = null;
  if (bestInd && lastBid !== undefined && bestInd[1].coefficient > coefOf(lastBid)) {
    independentIn = bestInd[0];
    bids.set(lastBid, bids.get(lastBid)! - 1);
  }

  // Performance Spots: one each to the conferences with the best single-season scores. Each conference has one
  // score, so no conference gets two; ties go to the better rank (`ranked` order, stable sort).
  // - lastSeason: the newest counted season (season Y membership): Y-1, or 2019 for 2021 since 2020 is excluded.
  // - currentSeason: this season's regular-season non-conference points per member (bowls and the CFP come after
  //   the field is set), so the spots are decided on the field and move week to week while the season runs.
  const performance: PlayoffResult["performance"] = [];
  let seasonScores: Map<string, number> | null = null;
  let candidates: PlayoffResult["performance"] = [];
  if (format.performanceBasis === "currentSeason") {
    const pts = scoreSeason(regular, m, coef.ranks, scoring.points);
    seasonScores = new Map(
      ranked.map((c) => {
        const ids = m.members.get(c)!;
        return [c, ids.reduce((sum, id) => sum + (pts.get(id)?.points ?? 0), 0) / ids.length];
      }),
    );
    candidates = ranked.map((c) => ({ conference: c, score: seasonScores!.get(c)! }));
  } else {
    const lastCounted = coef.window[coef.window.length - 1];
    if (lastCounted !== undefined) {
      candidates = ranked.map((c) => ({ conference: c, score: coef.conf.get(c)!.seasons.find((r) => r.season === lastCounted)!.score }));
    }
  }
  for (const p of candidates.sort((a, b) => b.score - a.score).slice(0, format.performanceSpots)) {
    performance.push(p);
    bids.set(p.conference, bids.get(p.conference)! + 1);
  }

  // Conference picks: champion first, then standings.
  type Pick = { teamId: number; conference: string | null; via: Via; champion: boolean; finish: number | null; groupCoef: number };
  const picks: Pick[] = [];
  // Rank bids left after any independent's take; a conference with none sends its champion to the Champions Path.
  const baseBids = (c: string) => rankBids(c) - (c === lastBid && independentIn !== null ? 1 : 0);
  const keepsChampion = (c: string) => format.bidlessPerformanceToRunnerUp && baseBids(c) <= 0;
  for (const c of ranked) {
    const n = bids.get(c)!;
    const st = byConf.get(c);
    if (!st || n <= 0) continue;
    const base = baseBids(c);
    // A bid-less conference's Performance Spot goes to its runner-up when its champion stays in the Champions Path.
    const skip = keepsChampion(c) ? 1 : 0;
    st.order.slice(skip, skip + n).forEach((r, i) => {
      // Bids beyond the conference's rank bids are its Performance Spot.
      const via: Via = i >= base ? { kind: "performance" } : { kind: "conference", rank: coef.ranks.get(c)! };
      const finish = skip + i + 1;
      picks.push({ teamId: r.teamId, conference: c, via, champion: finish === 1, finish, groupCoef: coefOf(c) });
    });
  }
  if (independentIn !== null) {
    picks.push({ teamId: independentIn, conference: null, via: { kind: "independent" }, champion: false, finish: null, groupCoef: coef.independents.get(independentIn)!.coefficient });
  }

  // Champions Path: champions of bid-less conferences, by record then coefficient. The top spots go in; with a
  // play-in, the last spot is a game between the next two (the higher ranked is the presumed winner).
  const championsPath = ranked
    .filter((c) => ((bids.get(c) ?? 0) <= 0 || keepsChampion(c)) && byConf.has(c))
    .map((c) => ({ ...byConf.get(c)!.order[0], conference: c }))
    .sort((a, b) => pct(b.wins, b.losses) - pct(a.wins, a.losses) || coefOf(b.conference) - coefOf(a.conference));
  const spots = format.championsPathSpots;
  const playIn =
    format.championsPathPlayIn && spots > 0 && championsPath.length >= spots + 1
      ? { a: championsPath[spots - 1], b: championsPath[spots] }
      : null;
  for (const w of championsPath.slice(0, spots)) {
    picks.push({ teamId: w.teamId, conference: w.conference, via: { kind: "champions" }, champion: true, finish: 1, groupCoef: coefOf(w.conference) });
  }

  // Bye seeds from the format's slots (champion or runner-up of a ranked conference); any slot that can't be
  // filled goes, in order, to the next-best remaining team. The rest: by conference coefficient, then finish.
  const restOrder = (a: Pick, b: Pick) => b.groupCoef - a.groupCoef || (a.finish ?? 0) - (b.finish ?? 0) || a.teamId - b.teamId;
  const slotPicks = format.byeSlots.map(
    (slot) =>
      picks.find((p) => p.via.kind !== "champions" && p.conference !== null && coef.ranks.get(p.conference) === slot.rank && p.finish === slot.finish) ?? null,
  );
  const rest = picks.filter((p) => !slotPicks.includes(p)).sort(restOrder);
  const byes = slotPicks.map((p) => p ?? rest.shift()).filter((p): p is Pick => p !== undefined);
  const seeded = [...byes, ...rest];
  const { order, swaps } = fixClashes(seeded.map((p) => p.conference), byes.length);

  const rec = (id: number) => {
    let wins = 0, losses = 0;
    for (const g of regular) {
      if (g.hp === g.ap || (g.h !== id && g.a !== id)) continue;
      if ((g.h === id) === g.hp > g.ap) wins++;
      else losses++;
    }
    return { wins, losses };
  };
  const confRec = (id: number, c: string | null) => {
    const r = c ? byConf.get(c)?.order.find((x) => x.teamId === id) : undefined;
    return { confWins: r?.confWins ?? 0, confLosses: r?.confLosses ?? 0 };
  };
  const field: FieldTeam[] = order.map((orig, i) => {
    const p = seeded[orig - 1];
    return { teamId: p.teamId, seed: i + 1, conference: p.conference, via: p.via, champion: p.champion, finish: p.finish, ...rec(p.teamId), ...confRec(p.teamId, p.conference) };
  });
  const bySeed = new Map(field.map((t) => [t.seed, t]));
  const firstRound = firstRoundPairs(field.length, byes.length).map(([a, b]) => [bySeed.get(a)!, bySeed.get(b)!] as [FieldTeam, FieldTeam]);

  const conferences: ConferenceRow[] = ranked.map((c) => {
    const st = byConf.get(c);
    return {
      conference: c,
      rank: coef.ranks.get(c)!,
      coefficient: coef.conf.get(c)!.coefficient,
      seasons: coef.conf.get(c)!.seasons,
      members: m.members.get(c)!.length,
      bids: Math.max(0, bids.get(c)!),
      performanceSpot: performance.some((p) => p.conference === c),
      ...(seasonScores ? { seasonScore: seasonScores.get(c)! } : {}),
      lostToIndependent: c === lastBid && independentIn !== null,
      champion: st?.champion ?? null,
      championBy: st?.by ?? null,
    };
  });
  const independents: IndependentRow[] = [...coef.independents.entries()]
    .map(([teamId, v]) => ({ teamId, ...v, qualifies: teamId === independentIn }))
    .sort((a, b) => b.coefficient - a.coefficient);

  const actual = [...new Set(games.filter((g) => g.cfp).flatMap((g) => [g.h, g.a]))];
  const standingsOut: Record<string, Standing[]> = {};
  for (const [c, st] of byConf) standingsOut[c] = st.order;

  return {
    season,
    format: format.id,
    byes: byes.length,
    window: coef.window,
    conferences,
    independents,
    performance,
    independentIn,
    field,
    firstRound,
    swaps,
    playIn,
    championsPath,
    standings: standingsOut,
    actual,
  };
}
