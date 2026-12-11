// One call from a season's games and stored model outputs to a ranked, selected, seeded and paired FCS Selection
// field. Shared by the page (in the browser) and scripts/fcs-field.ts. Pure. Spec: docs/fcs_spec.md.
//
// Selection: every conference champion (conferences of 8+ FBS members, the shared rule) gets a bid; at-large spots go
// in committee order to eligible teams (7 FBS wins), then, only if spots are left, to teams one win short. The top 16
// of the field are seeded in committee order (a champion's bid guarantees entry, not a seed); 1–8 get byes, 9–16 host
// round 1 against the unseeded teams, paired by geography (pairing.ts).

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";
import type { SeededBracket } from "../shared/bracket";
import { championOverrides, conferenceChampions, type Champion } from "../shared/select";
import { BUBBLE_SIZE, BYES, FCS_DEFAULTS, FIELD_SIZE, SEEDS, type FcsConfig } from "./config";
import { computePanel, eligibility, type Eligibility, type FcsPanel } from "./engine";
import { fcsBracket, pairFirstRound, roundTwoConferenceFlags, seededPairing, type LatLon, type Pairing } from "./pairing";

export { championOverrides, regularWeeks };

export interface FcsPlayoffInput {
  /** Completed games of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Count games through this stored week. */
  week: number;
  /** The season's last regular-season week. */
  lastRegularWeek: number;
  /** Resume Model score per FBS team at `week`. */
  resume: ReadonlyMap<number, number>;
  /** Best-Team Model results-only rank per FBS team at `week`. */
  bestNoPriorRank: ReadonlyMap<number, number>;
  cfbdIds: ReadonlyMap<number, number | null>;
  /** Home stadium per team id. */
  locations: ReadonlyMap<number, LatLon>;
  config?: FcsConfig;
  /** Conference -> team id (already resolved from CFBD ids). */
  overrides?: Readonly<Record<string, number>>;
}

export type BidType = "champion" | "at-large" | "at-large (one win short)";

export interface FcsSelection {
  champions: Champion[];
  conference: Map<number, string | null>;
  eligibility: Map<number, Eligibility>;
  bid: Map<number, BidType>;
  /** Field in committee order (seeds 1–16, then the unseeded teams as 17–24). */
  field: number[];
  seed: Map<number, number>;
  lastIn: number[];
  firstOut: number[];
  /** Rated teams in the at-large range kept out only by the win minimum (ranked above the last at-large team). */
  keptOut: number[];
}

export interface FcsPlayoff {
  panel: FcsPanel;
  selection: FcsSelection;
  pairing: Pairing | null;
  /** The same field paired by seed, for the travel comparison. */
  seededPairing: Pairing | null;
  bracket: SeededBracket | null;
  /** Bye seeds that could meet a conference mate in round 2 (flagged, not avoided). */
  roundTwoFlags: { seed: number; opponent: number }[];
  seasonComplete: boolean;
  config: FcsConfig;
}

export function runFcsPlayoff(input: FcsPlayoffInput): FcsPlayoff {
  const config = input.config ?? FCS_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = input.fbs.map(([id]) => id);
  const seasonComplete = input.week >= input.lastRegularWeek;
  const panel = computePanel({ games, fbsIds, resume: input.resume, bestNoPriorRank: input.bestNoPriorRank, cfbdIds: input.cfbdIds, config });
  const order = panel.rows.filter((r) => r.rank !== null).map((r) => r.teamId);
  const pos = new Map(order.map((id, i) => [id, i]));
  const byOrder = (a: number, b: number) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity) || a - b;

  const { champions, conference } = conferenceChampions({ games, seasonGames: regular, fbs: input.fbs, order, seasonComplete, overrides: input.overrides });
  const elig = new Map(panel.rows.map((r) => [r.teamId, eligibility(r, config.minFbsWins, seasonComplete)]));
  const bid = new Map<number, BidType>();
  for (const c of champions) if (pos.has(c.teamId)) bid.set(c.teamId, "champion");
  const atLarge: number[] = [];
  for (const level of ["eligible", "fallback"] as const) {
    for (const id of order) {
      if (bid.size >= FIELD_SIZE) break;
      if (bid.has(id) || elig.get(id) !== level) continue;
      bid.set(id, level === "eligible" ? "at-large" : "at-large (one win short)");
      atLarge.push(id);
    }
  }
  const field = [...bid.keys()].sort(byOrder);
  const seed = new Map(field.map((id, i) => [id, i + 1]));
  const lastAtLarge = atLarge.length ? Math.max(...atLarge.map((id) => pos.get(id)!)) : -1;
  const keptOut = order.filter((id, i) => i < lastAtLarge && !bid.has(id) && elig.get(id) !== "eligible");
  const selection: FcsSelection = {
    champions,
    conference,
    eligibility: elig,
    bid,
    field,
    seed,
    lastIn: [...atLarge].sort(byOrder).slice(-BUBBLE_SIZE),
    firstOut: order.filter((id) => !bid.has(id) && elig.get(id) !== "ineligible").slice(0, BUBBLE_SIZE),
    keptOut,
  };

  let pairing: Pairing | null = null;
  let seeded: Pairing | null = null;
  let bracket: SeededBracket | null = null;
  let roundTwoFlags: { seed: number; opponent: number }[] = [];
  if (field.length === FIELD_SIZE) {
    const bySeed = (s: number) => field[s - 1];
    const conferenceOf = (s: number) => conference.get(bySeed(s)) ?? null;
    const team = (s: number) => ({ seed: s, conference: conferenceOf(s), location: input.locations.get(bySeed(s)) ?? null });
    const met = metThisSeason(games);
    const pairingInput = {
      hosts: range(BYES + 1, SEEDS).map(team),
      visitors: range(SEEDS + 1, FIELD_SIZE).map(team),
      met: (a: number, b: number) => met(bySeed(a), bySeed(b)),
      flightMiles: config.flightMiles,
    };
    pairing = pairFirstRound(pairingInput);
    seeded = seededPairing(pairingInput);
    bracket = fcsBracket(pairing, SEEDS, BYES);
    roundTwoFlags = roundTwoConferenceFlags(bracket, conferenceOf);
  }
  return { panel, selection, pairing, seededPairing: seeded, bracket, roundTwoFlags, seasonComplete, config };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

function metThisSeason(games: readonly CGame[]): (a: number, b: number) => boolean {
  const pairs = new Set(games.map((g) => `${Math.min(g.h, g.a)}:${Math.max(g.h, g.a)}`));
  return (a, b) => pairs.has(`${Math.min(a, b)}:${Math.max(a, b)}`);
}
