// One call from a season's games and stored model outputs to a ranked, selected and bracketed Selection Sunday field.
// Shared by the page (in the browser) and scripts/basketball-field.ts. Pure. Spec: docs/basketball_spec.md.
//
// Selection: every conference champion (conferences of 8+ FBS members, the shared rule) gets a bid; at-large spots go
// in committee order until the field is full (28 with the First Four, 24 without). The seed list is the field in
// committee order. First Four: the last four at-large teams play two games, and so do the four lowest champions on
// the seed list (paired in order, 1 v 2 and 3 v 4, unless that makes a conference game); each game takes one bracket
// entry, placed on the seed list at the mean of its two teams' positions.

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";
import { championOverrides, conferenceChampions, type Champion } from "../shared/select";
import { BASKETBALL_DEFAULTS, BRACKET_TEAMS, BUBBLE_SIZE, FIRST_FOUR_TEAMS, type BasketballConfig } from "./config";
import { buildRegions, type Bracketing, type Entry } from "./bracketing";
import { computeSheet, type TeamSheet } from "./engine";
import { meetings } from "./util";

export { championOverrides, regularWeeks };

export interface BasketballInput {
  /** Completed games of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  week: number;
  lastRegularWeek: number;
  resume: ReadonlyMap<number, number>;
  bestRank: ReadonlyMap<number, number>;
  cfbdIds: ReadonlyMap<number, number | null>;
  config?: BasketballConfig;
  overrides?: Readonly<Record<string, number>>;
}

export interface FirstFourGame {
  kind: "at-large" | "champion";
  teams: [number, number];
  /** The bracket entry's seed-list position. */
  seed: number;
}

export interface BasketballSelection {
  champions: Champion[];
  conference: Map<number, string | null>;
  bid: Map<number, "champion" | "at-large">;
  /** Every selected team in committee order (the seed list). */
  field: number[];
  /** The 24 bracket entries by seed-list position. */
  entries: Entry[];
  firstFour: FirstFourGame[];
  lastIn: number[];
  firstOut: number[];
}

export interface BasketballPlayoff {
  sheet: TeamSheet;
  selection: BasketballSelection;
  bracket: Bracketing | null;
  seasonComplete: boolean;
  config: BasketballConfig;
}

export function runBasketballPlayoff(input: BasketballInput): BasketballPlayoff {
  const config = input.config ?? BASKETBALL_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = input.fbs.map(([id]) => id);
  const seasonComplete = input.week >= input.lastRegularWeek;
  const sheet = computeSheet({ games, fbsIds, resume: input.resume, bestRank: input.bestRank, cfbdIds: input.cfbdIds, config });
  const order = sheet.rows.filter((r) => r.rank !== null).map((r) => r.teamId);
  const pos = new Map(order.map((id, i) => [id, i]));
  const byOrder = (a: number, b: number) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity) || a - b;

  const { champions, conference } = conferenceChampions({ games, seasonComplete, seasonGames: regular, fbs: input.fbs, order, overrides: input.overrides });
  const firstFour = config.fieldMode === "first-four";
  const size = BRACKET_TEAMS + (firstFour ? FIRST_FOUR_TEAMS / 2 : 0);
  const bid = new Map<number, "champion" | "at-large">();
  for (const c of champions) if (pos.has(c.teamId)) bid.set(c.teamId, "champion");
  const atLarge: number[] = [];
  for (const id of order) {
    if (bid.size >= size) break;
    if (!bid.has(id)) {
      bid.set(id, "at-large");
      atLarge.push(id);
    }
  }
  const field = [...bid.keys()].sort(byOrder);
  const conf = (id: number) => conference.get(id) ?? null;

  // First Four games, then the 24 bracket entries.
  const ff: FirstFourGame[] = [];
  if (firstFour && field.length === size) {
    const lastFour = atLarge.slice(-4);
    const lowChamps = field.filter((id) => bid.get(id) === "champion").slice(-4);
    for (const [kind, four] of [
      ["at-large", lastFour],
      ["champion", lowChamps],
    ] as const) {
      for (const [a, b] of pairFour(four, conf)) ff.push({ kind, teams: [a, b], seed: 0 });
    }
  }
  const inFirstFour = new Set(ff.flatMap((g) => g.teams));
  const units: { teams: number[]; at: number; ff?: FirstFourGame }[] = [
    ...field.filter((id) => !inFirstFour.has(id)).map((id) => ({ teams: [id], at: pos.get(id)! })),
    ...ff.map((g) => ({ teams: [...g.teams], at: (pos.get(g.teams[0])! + pos.get(g.teams[1])!) / 2, ff: g })),
  ].sort((a, b) => a.at - b.at || Math.min(...a.teams.map((t) => pos.get(t)!)) - Math.min(...b.teams.map((t) => pos.get(t)!)));
  const entries: Entry[] = units.map((u, i) => {
    if (u.ff) u.ff.seed = i + 1;
    return { seed: i + 1, teams: u.teams };
  });

  const selection: BasketballSelection = {
    champions,
    conference,
    bid,
    field,
    entries,
    firstFour: ff,
    lastIn: [...atLarge].sort(byOrder).slice(-BUBBLE_SIZE),
    firstOut: order.filter((id) => !bid.has(id)).slice(0, BUBBLE_SIZE),
  };

  let bracket: Bracketing | null = null;
  if (entries.length === BRACKET_TEAMS) {
    const met = meetings(games);
    const confRank = new Map<number, number>();
    const seen = new Map<string, number>();
    for (const id of field) {
      const c = conf(id);
      if (c === null) continue;
      seen.set(c, (seen.get(c) ?? 0) + 1);
      confRank.set(id, seen.get(c)!);
    }
    bracket = buildRegions({ entries, conferenceOf: conf, meetings: met, topFour: (id) => (confRank.get(id) ?? 99) <= 4 });
  }
  return { sheet, selection, bracket, seasonComplete, config };
}

/** Pairs four teams (in seed-list order) 1 v 2 and 3 v 4, or 1 v 3 / 2 v 4, or 1 v 4 / 2 v 3 to avoid a conference game. */
export function pairFour(four: readonly number[], conf: (id: number) => string | null): [number, number][] {
  if (four.length < 4) return [];
  const [a, b, c, d] = four;
  const options: [number, number][][] = [
    [
      [a, b],
      [c, d],
    ],
    [
      [a, c],
      [b, d],
    ],
    [
      [a, d],
      [b, c],
    ],
  ];
  const clash = ([x, y]: [number, number]) => conf(x) !== null && conf(x) === conf(y);
  return options.find((o) => !o.some(clash)) ?? options[0];
}
