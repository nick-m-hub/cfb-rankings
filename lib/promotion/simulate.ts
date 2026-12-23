// The promotion replays with simulated schedules: every season, each conference or league in the replay plays a schedule
// of its own. Two teams that really met that season keep the real result; every other game is simulated from both teams'
// ratings. Linked Conferences orders teams by conference record, then résumé; National Leagues by résumé, since a team
// meets only 9 of its 33 rivals. The next season's lineups depend on the results, so each run is its own history. Pure; the page plays one run in the browser and scripts/promotion-sim.ts plays many for the odds.
// Decisions and checks are in docs/promotion_spec.md.

import { gaussian, normCdf, seededRandom } from "../models/math";
import { RESUME_PARAMS } from "../models/resume";
import { SOS_SD } from "../models/sos";
import { LEAGUE_NAMES } from "./config";
import { replaySteps, resumeCompare, type Replay, type ReplayInput, type SeasonInput, type SeasonPlay, type SeasonTeam } from "./engine";
import { linkedResult, linkedSetup, type LinkedInput, type LinkedReplay } from "./linked";

export const SIM = {
  /** Regular-season games per team; what the conference schedule leaves is played outside the conference. */
  games: 12,
  /** Conference games: 9 in the upper conferences of these pairs (Big Ten, Pac-12, Big 12), as in real life; 8 elsewhere. */
  nineGamePairs: [0, 2, 3] as readonly number[],
  /** League games in the National Leagues, as in the biggest real conferences. */
  leagueGames: 9,
  /** Home-field advantage in points: the average over 8,345 real FBS home games, 2014–2025. */
  hfa: 2.5,
  /** Spread of real margins around the ratings' prediction. */
  sd: SOS_SD,
  /** Runs behind the odds. */
  runs: 500,
} as const;

/** One season's real results and ratings, as shipped to the browser. */
export interface SimSeason {
  /** Best-Team Model rating after the regular season, in points. */
  ratings: Record<number, number>;
  /** Regular-season games between FBS teams, in date order: [home, away, home points, away points, 1 = neutral site] */
  games: [home: number, away: number, homePoints: number, awayPoints: number, neutral: 0 | 1][];
  /** Games against FCS teams: [team, points for, points against, the bubble team's chance of winning it] */
  fcs: [team: number, pointsFor: number, pointsAgainst: number, bubbleWin: number][];
}
export type SimData = Record<number, SimSeason>;

export interface PlayedGame {
  home: number;
  away: number;
  neutral: boolean;
  homeWon: boolean;
  /** Between two teams of the same conference (or national league) in this run. */
  conference: boolean;
  /** The real score; missing when the game was simulated. */
  score?: readonly [home: number, away: number];
}

export interface SimSchedule {
  games: PlayedGame[];
  fcs: SimSeason["fcs"];
}

export interface LinkedSimulation extends LinkedReplay {
  schedules: Map<number, SimSchedule>;
}

/** Finished seasons with ratings: the ones that can be simulated. */
export const simulatable = <T extends { seasons: SeasonInput[] }>(input: T, sim: SimData): T => ({ ...input, seasons: input.seasons.filter((s) => s.final && sim[s.season]) });

/** The same run and season always get the same luck. */
const seasonRandom = (run: number, season: number) => seededRandom(Math.imul(run, 0x9e3779b1) ^ Math.imul(season, 0x85ebca6b));

export function simulateLinked(input: LinkedInput, sim: SimData, { swaps, run }: { swaps: number; run: number }): LinkedSimulation {
  const setup = linkedSetup(simulatable(input, sim));
  const cfbd = (id: number) => input.cfbdId[id] ?? Number.MAX_SAFE_INTEGER;
  const steps = setup.pairs.map(({ input: pair, sizes }) => replaySteps(pair, { swaps, sizes }));
  let current = steps.map((s) => s.next());
  const schedules = new Map<number, SimSchedule>();
  for (const s of setup.seasons) {
    const conferences = current.flatMap((c, p) => (c.done ? [] : c.value.divisions.map((ids, d) => ({ ids, games: d === 0 && SIM.nineGamePairs.includes(p) ? 9 : 8 }))));
    const { play, schedule } = playSeason(s.teams, conferences, sim[s.season], cfbd, seasonRandom(run, s.season), "record");
    schedules.set(s.season, schedule);
    current = steps.map((g) => g.next(play));
  }
  return { ...linkedResult(setup, current.map((c) => c.value as Replay)), schedules };
}

export interface LeagueSimulation extends Replay {
  schedules: Map<number, SimSchedule>;
}

export function simulateLeagues(input: ReplayInput, sim: SimData, { swaps, run }: { swaps: number; run: number }): LeagueSimulation {
  const cfbd = (id: number) => input.cfbdId[id] ?? Number.MAX_SAFE_INTEGER;
  const steps = replaySteps(simulatable(input, sim), { swaps });
  const schedules = new Map<number, SimSchedule>();
  let step = steps.next();
  while (!step.done) {
    const { input: s, divisions } = step.value;
    const { play, schedule } = playSeason(s.teams, divisions.map((ids) => ({ ids, games: SIM.leagueGames })), sim[s.season], cfbd, seasonRandom(run, s.season), "resume");
    schedules.set(s.season, schedule);
    step = steps.next(play);
  }
  return { ...step.value, schedules };
}

const key = (a: number, b: number) => (a < b ? a * 1e6 + b : b * 1e6 + a);

interface Prepared {
  /** Real meetings, first one only: a title-game rematch isn't a second conference game. */
  real: Map<number, SimSeason["games"][number]>;
  /** The bubble team's chance of beating each team at home, at a neutral site and away. */
  bubble: Map<number, readonly [home: number, neutral: number, away: number]>;
}
const prepared = new WeakMap<SimSeason, Prepared>();

/** The parts of a season that are the same in every run. */
function prepare(sim: SimSeason): Prepared {
  let p = prepared.get(sim);
  if (p) return p;
  const real: Prepared["real"] = new Map();
  for (const g of sim.games) if (!real.has(key(g[0], g[1]))) real.set(key(g[0], g[1]), g);
  const rated = Object.values(sim.ratings).sort((a, b) => b - a);
  const line = rated[Math.min(RESUME_PARAMS.benchmarkRank, rated.length) - 1];
  const chance = (rating: number, edge: number) => normCdf((line - rating + edge) / SIM.sd);
  p = { real, bubble: new Map(Object.entries(sim.ratings).map(([id, v]) => [Number(id), [chance(v, SIM.hfa), chance(v, 0), chance(v, -SIM.hfa)]])) };
  prepared.set(sim, p);
  return p;
}

export function playSeason(
  list: readonly SeasonTeam[],
  conferences: readonly { ids: readonly number[]; games: number }[],
  sim: SimSeason,
  cfbd: (id: number) => number,
  rand: () => number,
  /** What orders teams first: conference record (résumé breaks ties) or résumé alone. */
  order: "record" | "resume",
): { play: SeasonPlay; schedule: SimSchedule } {
  const { ratings, fcs } = sim;
  const { real, bubble } = prepare(sim);
  const realConference = new Map(list.map((t) => [t[0], t[1]]));
  const mine = new Map(conferences.flatMap((c, i) => c.ids.map((id): [number, number] => [id, i])));
  const mates = (a: number, b: number) => mine.get(a) === mine.get(b);
  // Independents share a stored conference name (or none) but not a conference.
  const realMates = (a: number, b: number) => {
    const c = realConference.get(a);
    return c != null && c !== "FBS Independents" && c === realConference.get(b);
  };

  const pairings: [number, number][] = [];
  for (const c of conferences) {
    const s = new Pairer(c.ids, () => Math.min(c.games, c.ids.length - 1), rand);
    for (const [h, a] of real.values()) if (s.has(h) && s.has(a)) s.keep(h, a);
    s.fill();
    pairings.push(...s.pairs());
  }
  const all = conferences.flatMap((c) => c.ids);
  const fcsGames = new Map<number, number>();
  for (const [id] of fcs) fcsGames.set(id, (fcsGames.get(id) ?? 0) + 1);
  const outside = new Pairer(all, (id) => Math.max(0, SIM.games - conferences[mine.get(id)!].games - (fcsGames.get(id) ?? 0)), rand, (a, b) => !mates(a, b));
  // Real non-conference games first, then real conference games between teams this replay has split up.
  for (const split of [false, true]) for (const [h, a] of real.values()) if (mine.has(h) && mine.has(a) && !mates(h, a) && realMates(h, a) === split) outside.keep(h, a);
  outside.fill();
  pairings.push(...outside.pairs());

  const normal = gaussian(rand);
  const homes = new Map<number, number>();
  const played = pairings.map(([a, b]): PlayedGame => {
    const conference = mates(a, b);
    const g = real.get(key(a, b));
    if (g) return { home: g[0], away: g[1], neutral: g[4] === 1, homeWon: g[2] > g[3], conference, score: [g[2], g[3]] };
    const diff = (homes.get(a) ?? 0) - (homes.get(b) ?? 0) || rand() - 0.5;
    const [home, away] = diff < 0 ? [a, b] : [b, a];
    homes.set(home, (homes.get(home) ?? 0) + 1);
    const margin = ratings[home] - ratings[away] + SIM.hfa + SIM.sd * normal();
    return { home, away, neutral: false, homeWon: margin > 0, conference };
  });

  // Résumé as in the Resume Model: each result minus the chance the 24th-best team would have won that game.
  const totals = new Map(all.map((id) => [id, { w: 0, l: 0, cw: 0, cl: 0, score: 0 }]));
  const add = (id: number, won: boolean, chance: number, conference: boolean) => {
    const t = totals.get(id);
    if (!t) return;
    if (won) t.w++;
    else t.l++;
    if (conference && won) t.cw++;
    else if (conference) t.cl++;
    t.score += (won ? 1 : 0) - chance;
  };
  for (const g of played) {
    add(g.home, g.homeWon, bubble.get(g.away)![g.neutral ? 1 : 0], g.conference);
    add(g.away, !g.homeWon, bubble.get(g.home)![g.neutral ? 1 : 2], g.conference);
  }
  for (const [id, pf, pa, chance] of fcs) add(id, pf > pa, chance, false);

  const teams = new Map(all.map((id): [number, SeasonTeam] => {
    const t = totals.get(id)!;
    return [id, [id, realConference.get(id) ?? null, t.score, t.w, t.l, 0]];
  }));
  const byResume = resumeCompare(teams, cfbd);
  const pct = (id: number) => {
    const { cw, cl } = totals.get(id)!;
    return cw + cl ? cw / (cw + cl) : 0;
  };
  return {
    play: {
      teams,
      compare: order === "resume" ? byResume : (a, b) => pct(b) - pct(a) || byResume(a, b),
      national: new Map([...all].sort(byResume).map((id, i) => [id, i + 1])),
      league: new Map([...totals].map(([id, t]) => [id, [t.cw, t.cl]])),
    },
    schedule: { games: played, fcs },
  };
}

/** Pairs teams off until everyone has its number of games, never the same two twice. */
class Pairer {
  private need: Map<number, number>;
  private met: Map<number, Set<number>>;
  private kept: [number, number][] = [];
  private made: [number, number][] = [];

  constructor(
    private ids: readonly number[],
    games: (id: number) => number,
    private rand: () => number,
    private allowed: (a: number, b: number) => boolean = () => true,
  ) {
    this.need = new Map(ids.map((id) => [id, games(id)]));
    this.met = new Map(ids.map((id) => [id, new Set()]));
  }

  has(id: number) {
    return this.need.has(id);
  }

  pairs() {
    return [...this.kept, ...this.made];
  }

  /** Keep a real game if both teams still have room. */
  keep(a: number, b: number) {
    if (this.need.get(a)! > 0 && this.need.get(b)! > 0 && this.free(a, b)) this.add(a, b, this.kept);
  }

  private free(a: number, b: number) {
    return a !== b && !this.met.get(a)!.has(b) && this.allowed(a, b);
  }

  private add(a: number, b: number, to: [number, number][]) {
    to.push([a, b]);
    this.met.get(a)!.add(b);
    this.met.get(b)!.add(a);
    this.need.set(a, this.need.get(a)! - 1);
    this.need.set(b, this.need.get(b)! - 1);
  }

  /** The team with the most games still to find, at random among equals. */
  private neediest(from: readonly number[]) {
    let best: number | null = null;
    let score = -1;
    for (const id of from) {
      const v = this.need.get(id)! + this.rand();
      if (v > score) [best, score] = [id, v];
    }
    return best;
  }

  fill() {
    for (;;) {
      const open = this.ids.filter((id) => this.need.get(id)! > 0);
      const a = this.neediest(open);
      if (a === null) return;
      const b = this.neediest(open.filter((id) => this.free(a, id)));
      if (b !== null) this.add(a, b, this.made);
      // Nobody left to play: break up a made-up game, then a real one, or give up on this game if none fits.
      else if (!this.split(a, open, this.made) && !this.split(a, open, this.kept)) this.need.set(a, this.need.get(a)! - 1);
    }
  }

  /** Replace a game x–y with a–x and b–y, where b is another team short of a game (or a itself, short of two). */
  private split(a: number, open: readonly number[], games: [number, number][]): boolean {
    const partners = this.need.get(a)! > 1 ? [...open] : open.filter((id) => id !== a);
    const from = Math.floor(this.rand() * games.length);
    for (const b of partners) {
      for (let k = 0; k < games.length; k++) {
        const i = (from + k) % games.length;
        const game = games[i];
        for (const [x, y] of [game, [game[1], game[0]]]) {
          if (x === b || y === a || !this.free(a, x) || !this.free(b, y)) continue;
          games.splice(i, 1);
          this.met.get(x)!.delete(y);
          this.met.get(y)!.delete(x);
          this.need.set(x, this.need.get(x)! + 1);
          this.need.set(y, this.need.get(y)! + 1);
          this.add(a, x, this.made);
          this.add(b, y, this.made);
          return true;
        }
      }
    }
    return false;
  }
}

/** Share of runs each team spent in its pair's upper conference, by season. */
export type UpperOdds = Record<number, Record<number, number>>;
/** simulation.json, written by scripts/promotion-sim.ts. Odds are by swaps setting. */
export interface SimulationFile {
  data: SimData;
  odds: Record<number, UpperOdds>;
  leagueOdds: Record<number, LeagueOdds>;
}
/** Share of runs each team spent in each national league, top league first, by season. */
export type LeagueOdds = Record<number, Record<number, number[]>>;

export function leagueOdds(input: ReplayInput, sim: SimData, swaps: number, runs: number = SIM.runs): LeagueOdds {
  const counts: LeagueOdds = {};
  for (let i = 1; i <= runs; i++)
    for (const s of simulateLeagues(input, sim, { swaps, run: -i }).seasons) {
      const c = (counts[s.season] ??= {});
      for (const r of s.divisions.flat()) (c[r.teamId] ??= LEAGUE_NAMES.map(() => 0))[r.division]++;
    }
  for (const c of Object.values(counts)) for (const id in c) c[id] = c[id].map((n) => Math.round((n / runs) * 1e3) / 1e3);
  return counts;
}

export function upperOdds(input: LinkedInput, sim: SimData, swaps: number, runs: number = SIM.runs): UpperOdds {
  const counts: UpperOdds = {};
  // Run numbers no visitor starts from, so the odds don't include the history on screen.
  for (let i = 1; i <= runs; i++)
    for (const s of simulateLinked(input, sim, { swaps, run: -i }).seasons) {
      const c = (counts[s.season] ??= {});
      for (const [up, low] of s.pairs) {
        for (const r of up) c[r.teamId] = (c[r.teamId] ?? 0) + 1;
        for (const r of low) c[r.teamId] ??= 0;
      }
    }
  for (const c of Object.values(counts)) for (const id in c) c[id] = Math.round((c[id] / runs) * 1e3) / 1e3;
  return counts;
}

/** Share of a season's conference (or league) games that were simulated. */
export function simulatedShare({ games }: SimSchedule): number {
  const conference = games.filter((g) => g.conference);
  return conference.length ? conference.filter((g) => !g.score).length / conference.length : 0;
}

/** A `?run=` value; anything missing or out of range means the first run. */
export function parseRun(v: string | null | undefined): number {
  const n = v ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 1e6 ? n : 1;
}
