// Promotion and relegation replay: four national divisions, each season ordered by résumé score, a fixed number of
// teams up and down at each boundary, and the result carried into the next season. Pure and fast (well under 10 ms
// for every season), so the page's swaps slider reruns it in the browser.

import { DIVISION_SIZES, FROZEN_SEASONS } from "./config";

/** [teamId, conference (null = independent), résumé score (null = no games yet), wins, losses, ties] */
export type SeasonTeam = [id: number, conference: string | null, score: number | null, wins: number, losses: number, ties: number];

export interface SeasonInput {
  season: number;
  /** Last regular-season week with a completed game; bowls and playoff games are never included. */
  week: number;
  /** False while regular-season games remain, so movement is only "if the season ended today". */
  final: boolean;
  teams: SeasonTeam[];
}

export interface ReplayInput {
  /** Ratings that set the first divisions, higher = better. Teams without one start at the bottom. */
  start: [teamId: number, rating: number][];
  /** Any order. Seasons in FROZEN_SEASONS may be left out: they are skipped either way. */
  seasons: SeasonInput[];
  /** CFBD ids, the last tiebreak. */
  cfbdId: Record<number, number | null>;
}

/** How a team came to be in its division this season. */
export type Arrival = "promoted" | "relegated" | "filled" | "new" | null;

export interface DivisionRow {
  teamId: number;
  conference: string | null;
  /** 0-based division and 1-based finish within it. */
  division: number;
  finish: number;
  score: number | null;
  wins: number;
  losses: number;
  ties: number;
  /** Rank by résumé score among every FBS team this season. */
  nationalRank: number;
  arrival: Arrival;
  /** Where this season's finish sends the team. */
  move: "up" | "down" | null;
  /** Wins and losses against teams in its own division; simulated schedules only. */
  league?: readonly [wins: number, losses: number];
}

export interface SeasonResult {
  season: number;
  week: number;
  final: boolean;
  divisions: DivisionRow[][];
}

export interface HistoryRow extends DivisionRow {
  season: number;
  final: boolean;
}

export interface Replay {
  seasons: SeasonResult[];
  history: Map<number, HistoryRow[]>;
}

export interface ReplayOptions {
  swaps: number;
  /** Teams in every division but the last. */
  sizes?: readonly number[];
  /** National rank per season, when `seasons` holds only some of FBS. */
  national?: ReadonlyMap<number, ReadonlyMap<number, number>>;
}

/** Best résumé first; ties go to more wins, then the lower CFBD id. Teams without a score come last. */
export function resumeCompare(teams: ReadonlyMap<number, SeasonTeam>, cfbd: (id: number) => number) {
  return (a: number, b: number) => {
    const [, , sa, wa] = teams.get(a)!;
    const [, , sb, wb] = teams.get(b)!;
    if (sa !== sb) return sa === null ? 1 : sb === null ? -1 : sb - sa;
    return wb - wa || cfbd(a) - cfbd(b);
  };
}

/** What a season's games decided, for the divisions it was given. */
export interface SeasonPlay {
  teams: ReadonlyMap<number, SeasonTeam>;
  /** Order within a division, best first. */
  compare: (a: number, b: number) => number;
  national: ReadonlyMap<number, number>;
  league?: ReadonlyMap<number, readonly [number, number]>;
}

/** Real results: the same whatever division a team is in. */
export function replay(input: ReplayInput, options: ReplayOptions): Replay {
  const cfbd = (id: number) => input.cfbdId[id] ?? Number.MAX_SAFE_INTEGER;
  const steps = replaySteps(input, options);
  let step = steps.next();
  while (!step.done) {
    const { season, teams: list } = step.value.input;
    const teams = new Map(list.map((t) => [t[0], t]));
    const compare = resumeCompare(teams, cfbd);
    step = steps.next({ teams, compare, national: options.national?.get(season) ?? new Map([...teams.keys()].sort(compare).map((id, i) => [id, i + 1])) });
  }
  return step.value;
}

/**
 * The replay one season at a time: yields the season's divisions before a game is played and takes back the results,
 * so simulated schedules can depend on who is in each division.
 */
export function* replaySteps(input: ReplayInput, { swaps, sizes = DIVISION_SIZES }: ReplayOptions): Generator<{ input: SeasonInput; divisions: number[][] }, Replay, SeasonPlay> {
  const n = sizes.length + 1;
  const seasons = input.seasons.filter((s) => !FROZEN_SEASONS.includes(s.season)).sort((a, b) => a.season - b.season);
  const results: SeasonResult[] = [];
  const history = new Map<number, HistoryRow[]>();
  const cfbd = (id: number) => input.cfbdId[id] ?? Number.MAX_SAFE_INTEGER;

  // Each division in the order a vacancy above is filled from: best finish last season first, then arrivals.
  let divisions: number[][] | null = null;
  let arrivals = new Map<number, Arrival>();

  for (const s of seasons) {
    const teams = new Map(s.teams.map((t) => [t[0], t]));
    if (divisions === null) {
      const rating = new Map(input.start);
      const order = [...teams.keys()].sort((a, b) => (rating.get(b) ?? -Infinity) - (rating.get(a) ?? -Infinity) || cfbd(a) - cfbd(b));
      divisions = Array.from({ length: n }, () => []);
      let d = 0;
      for (const id of order) {
        while (d < n - 1 && divisions[d].length >= sizes[d]) d++;
        // An unrated team is new to FBS, so it starts at the bottom even if there is room above.
        divisions[rating.has(id) ? d : n - 1].push(id);
      }
    } else {
      const placed = new Set(divisions.flat());
      divisions = divisions.map((list) => list.filter((id) => teams.has(id)));
      for (const id of [...teams.keys()].sort((a, b) => cfbd(a) - cfbd(b))) {
        if (placed.has(id)) continue;
        divisions[n - 1].push(id);
        arrivals.set(id, "new");
      }
      // A team that left FBS leaves a gap: the best remaining team below moves up, and so on down.
      for (let d = 0; d < n - 1; d++) {
        while (divisions[d].length < sizes[d] && divisions[d + 1].length > 0) {
          const id = divisions[d + 1].shift()!;
          divisions[d].push(id);
          arrivals.set(id, "filled");
        }
      }
    }

    const play: SeasonPlay = yield { input: s, divisions };
    const ordered = divisions.map((list) => [...list].sort(play.compare));

    const rows = ordered.map((list, d) =>
      list.map((id, i): DivisionRow => {
        const [, conference, score, wins, losses, ties] = play.teams.get(id)!;
        const league = play.league?.get(id);
        const move = d > 0 && i < swaps ? "up" : d < n - 1 && i >= list.length - swaps ? "down" : null;
        return { teamId: id, conference, division: d, finish: i + 1, score, wins, losses, ties, nationalRank: play.national.get(id)!, arrival: arrivals.get(id) ?? null, move, ...(league && { league }) };
      }),
    );
    results.push({ season: s.season, week: s.week, final: s.final, divisions: rows });
    for (const r of rows.flat()) {
      const list = history.get(r.teamId) ?? [];
      list.push({ ...r, season: s.season, final: s.final });
      history.set(r.teamId, list);
    }

    arrivals = new Map();
    const next: number[][] = rows.map((list) => list.filter((r) => r.move === null).map((r) => r.teamId));
    for (const r of rows.flat()) {
      if (r.move === null) continue;
      next[r.division + (r.move === "up" ? -1 : 1)].push(r.teamId);
      arrivals.set(r.teamId, r.move === "up" ? "promoted" : "relegated");
    }
    divisions = next;
  }
  return { seasons: results, history };
}

export interface SwapStats {
  /** Swaps made across finished seasons (one team up, one down). */
  swaps: number;
  /** Swaps where the promoted team out-ranked the relegated one by résumé score that season. */
  better: number;
  /** Teams that have ever played in Division 1. */
  topDivision: number;
}

/**
 * How well the movement matches the seasons teams had. Within a boundary the last team promoted is compared with the
 * first team relegated, and so on outward: the closest call is always one of the pairs, so it can't be hidden.
 */
export function swapStats({ seasons, history }: Replay): SwapStats {
  let swaps = 0;
  let better = 0;
  for (const s of seasons) {
    if (!s.final) continue;
    for (let d = 1; d < s.divisions.length; d++) {
      const up = s.divisions[d].filter((r) => r.move === "up").reverse();
      const down = s.divisions[d - 1].filter((r) => r.move === "down");
      up.forEach((r, i) => {
        swaps++;
        if (r.nationalRank < down[i].nationalRank) better++;
      });
    }
  }
  return { swaps, better, topDivision: [...history.values()].filter((h) => h.some((r) => r.division === 0)).length };
}

export interface ConferenceLeagues {
  name: string;
  /** The conference's teams in each league, top league first, best finish first. */
  leagues: DivisionRow[][];
  total: number;
}

/**
 * One season's teams by conference and league. Most teams in the top league first, then the next league down, then
 * name. `label` turns a stored conference into the name to group by; `last` (independents) always sorts to the end.
 */
export function byConference(divisions: DivisionRow[][], label: (conference: string | null) => string, last: string): ConferenceLeagues[] {
  const groups = new Map<string, ConferenceLeagues>();
  for (const r of divisions.flat()) {
    const name = label(r.conference);
    const g = groups.get(name) ?? { name, leagues: divisions.map(() => []), total: 0 };
    g.leagues[r.division].push(r);
    g.total++;
    groups.set(name, g);
  }
  return [...groups.values()].sort((a, b) => {
    if ((a.name === last) !== (b.name === last)) return a.name === last ? 1 : -1;
    const d = a.leagues.findIndex((l, i) => l.length !== b.leagues[i].length);
    return d === -1 ? a.name.localeCompare(b.name) : b.leagues[d].length - a.leagues[d].length;
  });
}
