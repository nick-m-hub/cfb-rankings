// Linked Conferences: each 2014 power conference is tied to a lower one, and the two swap teams every season. A team
// never leaves its pair, so each pair is the National Leagues replay with two divisions (0 = upper, 1 = lower). Pure;
// the page's swaps slider reruns it in the browser. Decisions are in docs/promotion_spec.md.

import { FROZEN_SEASONS, type SwapRange } from "./config";
import { replay, resumeCompare, swapStats, type DivisionRow, type HistoryRow, type Replay, type ReplayInput, type ReplayOptions, type SeasonInput } from "./engine";
import { seedPlayoff, type Playoff, type Strength } from "./playoff";

export interface Tier {
  /** The conference's name in the stored data. */
  conference: string;
  name: string;
  /** For chart axes and bracket tags. */
  short: string;
}

/** Upper and lower conference of each pair, by geography (Nick, 2026-12-22). */
export const PAIRS: readonly (readonly [Tier, Tier])[] = [
  [{ conference: "Big Ten", name: "Big Ten", short: "B1G" }, { conference: "Mid-American", name: "MAC", short: "MAC" }],
  [{ conference: "SEC", name: "SEC", short: "SEC" }, { conference: "Sun Belt", name: "Sun Belt", short: "SBC" }],
  [{ conference: "Pac-12", name: "Pac-12", short: "P12" }, { conference: "Mountain West", name: "Mountain West", short: "MW" }],
  [{ conference: "Big 12", name: "Big 12", short: "B12" }, { conference: "Conference USA", name: "C-USA", short: "USA" }],
  [{ conference: "ACC", name: "ACC", short: "ACC" }, { conference: "American Athletic", name: "American", short: "AAC" }],
];

/** Where independents are placed, by CFBD id. */
const INDEPENDENTS: Record<number, string> = {
  87: "ACC", // Notre Dame
  252: "Mountain West", // BYU
  349: "American Athletic", // Army
  2426: "American Athletic", // Navy
  2335: "Conference USA", // Liberty, independent when it joined FBS in 2018
};
/** Pair for a future newcomer with no conference in PAIRS: most new FBS teams have joined C-USA. */
const FALLBACK = "Conference USA";

export const LINKED_SWAPS: SwapRange = { min: 1, max: 4, default: 2 };
/** Playoff spots guaranteed to each upper conference (20 in all, plus the open spots). */
export const SPOTS_PER_CONFERENCE = 4;

export interface LinkedSeason {
  season: number;
  week: number;
  final: boolean;
  /** Same order as PAIRS; each is [upper, lower] rows by finish. */
  pairs: [DivisionRow[], DivisionRow[]][];
}

export interface LinkedReplay {
  seasons: LinkedSeason[];
  history: Map<number, HistoryRow[]>;
  /** Index into PAIRS; a team keeps its pair for good. */
  pairOf: Map<number, number>;
  stats: LinkedStats;
}

export interface LinkedStats {
  swaps: number;
  /** Swaps where the promoted team out-ranked the relegated one. */
  better: number;
  /** Teams that began in a lower conference and have since played in the upper one. */
  climbers: number;
}

export interface LinkedInput {
  seasons: SeasonInput[];
  cfbdId: Record<number, number | null>;
}

/** The seasons played, each team's pair, and the replay to run for each pair. */
export interface LinkedSetup {
  seasons: SeasonInput[];
  pairOf: Map<number, number>;
  /** Same order as PAIRS. */
  pairs: { input: ReplayInput; sizes: number[] }[];
}

export function linkedSetup(input: LinkedInput): LinkedSetup {
  const seasons = input.seasons.filter((s) => !FROZEN_SEASONS.includes(s.season)).sort((a, b) => a.season - b.season);
  const home = (id: number, conference: string | null): [pair: number, tier: number] => {
    for (const c of [conference, INDEPENDENTS[input.cfbdId[id] ?? -1], FALLBACK]) {
      const pair = PAIRS.findIndex((p) => p.some((t) => t.conference === c));
      if (pair !== -1) return [pair, PAIRS[pair][0].conference === c ? 0 : 1];
    }
    throw new Error(`No pair for team ${id}`);
  };

  const pairOf = new Map<number, number>();
  const upper = new Set<number>();
  seasons.forEach((s, i) => {
    for (const [id, conference] of s.teams) {
      if (pairOf.has(id)) continue;
      const [pair, tier] = home(id, conference);
      pairOf.set(id, pair);
      // Only the first season's lineup starts in an upper conference; later arrivals start below.
      if (i === 0 && tier === 0) upper.add(id);
    }
  });

  const first = seasons[0]?.teams.map(([id]) => id) ?? [];
  const pairs = PAIRS.map((_, p) => {
    const start = first.filter((id) => pairOf.get(id) === p).map((id): [number, number] => [id, upper.has(id) ? 1 : 0]);
    return {
      input: { start, cfbdId: input.cfbdId, seasons: seasons.map((s) => ({ ...s, teams: s.teams.filter(([id]) => pairOf.get(id) === p) })) },
      sizes: [start.filter(([, r]) => r === 1).length],
    };
  });
  return { seasons, pairOf, pairs };
}

export function linkedResult({ seasons, pairOf }: LinkedSetup, runs: readonly Replay[]): LinkedReplay {
  const history = new Map(runs.flatMap((r) => [...r.history]));
  const stats = runs.map(swapStats);
  return {
    seasons: seasons.map((s, i) => ({ season: s.season, week: s.week, final: s.final, pairs: runs.map((r) => [r.seasons[i].divisions[0], r.seasons[i].divisions[1]]) })),
    history,
    pairOf,
    stats: {
      swaps: stats.reduce((n, x) => n + x.swaps, 0),
      better: stats.reduce((n, x) => n + x.better, 0),
      climbers: [...history.values()].filter((h) => h[0].division === 1 && h.some((r) => r.division === 0)).length,
    },
  };
}

export function replayLinked(input: LinkedInput, { swaps }: Pick<ReplayOptions, "swaps">): LinkedReplay {
  const setup = linkedSetup(input);
  const cfbd = (id: number) => input.cfbdId[id] ?? Number.MAX_SAFE_INTEGER;
  const national = new Map(
    setup.seasons.map((s) => {
      const teams = new Map(s.teams.map((t) => [t[0], t]));
      return [s.season, new Map([...teams.keys()].sort(resumeCompare(teams, cfbd)).map((id, k) => [id, k + 1]))];
    }),
  );
  return linkedResult(setup, setup.pairs.map(({ input: pair, sizes }) => replay(pair, { swaps, sizes, national })));
}

/** The upper conferences' best four each, plus the best résumés left from any conference. */
export function buildLinkedPlayoff({ pairs }: LinkedSeason, strength: Strength | null | undefined): Playoff {
  return seedPlayoff(pairs.flatMap(([up]) => up.slice(0, SPOTS_PER_CONFERENCE)), pairs.flat(2), strength);
}
