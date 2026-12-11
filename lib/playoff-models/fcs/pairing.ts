// FCS Selection Playoff: round-1 pairing by geography, as the FCS committee pairs its unseeded teams. Pure.
//
// The 8 unseeded teams (17–24) are assigned to the 8 hosts (seeds 9–16), choosing among all 8! assignments the one
// that minimizes, in order:
//   1. same-conference games between teams that met in the regular season (the FCS forbids these; only counted so a
//      field with no legal assignment still gets a bracket, flagged),
//   2. flights (stadiums more than `flightMiles` apart, great-circle),
//   3. non-conference regular-season rematches (avoided only if that adds no flight, as the FCS does),
//   4. total miles,
//   5. distance from the seeded pairing (9v24 … 16v17), so equal-travel choices stay predictable.
// Round 2 is fixed by seed (1 meets the 16-seed's game winner … 8 the 9-seed's), never reseeded.

import { bracketOrder } from "../npi/select";
import type { SeededBracket, SeedSlot } from "../shared/bracket";

export type LatLon = readonly [number, number];

const EARTH_MILES = 3958.8;

/** Great-circle distance in miles. */
export function miles(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface PairingTeam {
  seed: number;
  conference: string | null;
  location: LatLon | null;
}

export interface PairingInput {
  /** Host seeds (9–16) and visitor seeds (17–24). */
  hosts: readonly PairingTeam[];
  visitors: readonly PairingTeam[];
  /** True if the two seeds played each other this regular season. */
  met: (a: number, b: number) => boolean;
  flightMiles: number;
}

export interface PairedGame {
  host: number;
  visitor: number;
  /** Null when a stadium location is missing (counted as a flight). */
  miles: number | null;
  flight: boolean;
  rematch: boolean;
  /** Same conference (allowed only when they didn't meet). */
  sameConference: boolean;
  /** Same conference and they met: against the FCS rule, kept only because no assignment avoided it. */
  conferenceClash: boolean;
}

export interface Pairing {
  games: PairedGame[];
  flights: number;
  totalMiles: number;
}

const COST_KEYS = 5;

function gameOf(h: PairingTeam, v: PairingTeam, input: PairingInput): PairedGame {
  const d = h.location && v.location ? miles(h.location, v.location) : null;
  const sameConference = h.conference !== null && h.conference === v.conference;
  const met = input.met(h.seed, v.seed);
  return {
    host: h.seed,
    visitor: v.seed,
    miles: d,
    flight: d === null || d > input.flightMiles,
    rematch: met && !sameConference,
    sameConference,
    conferenceClash: sameConference && met,
  };
}

function costOf(g: PairedGame, slotVisitor: number): number[] {
  return [g.conferenceClash ? 1 : 0, g.flight ? 1 : 0, g.rematch ? 1 : 0, g.miles ?? 0, Math.abs(g.visitor - slotVisitor)];
}

/** Best assignment by exhaustive search (8! = 40,320 for the 24-team field). */
export function pairFirstRound(input: PairingInput): Pairing {
  const { hosts, visitors } = input;
  if (hosts.length !== visitors.length) throw new Error(`pairing: ${hosts.length} hosts, ${visitors.length} visitors`);
  const n = hosts.length;
  // Seeded pairing for the tiebreak: best host meets the worst visitor.
  const hostOrder = [...hosts].sort((a, b) => a.seed - b.seed);
  const visitorOrder = [...visitors].sort((a, b) => b.seed - a.seed);
  const slotVisitor = new Map(hostOrder.map((h, i) => [h.seed, visitorOrder[i].seed]));
  const games = hostOrder.map((h) => visitors.map((v) => gameOf(h, v, input)));
  const cost = games.map((row, i) => row.map((g) => costOf(g, slotVisitor.get(hostOrder[i].seed)!)));

  let best: number[] | null = null;
  let bestCost: number[] = [];
  const perm: number[] = [];
  const used = new Array<boolean>(n).fill(false);
  const acc = new Array<number>(COST_KEYS).fill(0);
  const less = (a: readonly number[], b: readonly number[]) => {
    for (let k = 0; k < COST_KEYS; k++) {
      // Miles compare with a small tolerance so float noise doesn't beat the seed tiebreak.
      const eps = k === 3 ? 1e-6 : 0;
      if (a[k] < b[k] - eps) return true;
      if (a[k] > b[k] + eps) return false;
    }
    return false;
  };
  const walk = (i: number) => {
    if (best && (acc[0] > bestCost[0] || (acc[0] === bestCost[0] && acc[1] > bestCost[1]))) return; // prune
    if (i === n) {
      if (!best || less(acc, bestCost)) {
        best = [...perm];
        bestCost = [...acc];
      }
      return;
    }
    for (let j = 0; j < n; j++) {
      if (used[j]) continue;
      used[j] = true;
      perm.push(j);
      for (let k = 0; k < COST_KEYS; k++) acc[k] += cost[i][j][k];
      walk(i + 1);
      for (let k = 0; k < COST_KEYS; k++) acc[k] -= cost[i][j][k];
      perm.pop();
      used[j] = false;
    }
  };
  walk(0);
  const chosen = (best ?? []).map((j, i) => games[i][j]);
  return {
    games: chosen,
    flights: chosen.filter((g) => g.flight).length,
    totalMiles: chosen.reduce((s, g) => s + (g.miles ?? 0), 0),
  };
}

/** The same field paired by seed (9v24 … 16v17), for comparison. */
export function seededPairing(input: PairingInput): Pairing {
  const hostOrder = [...input.hosts].sort((a, b) => a.seed - b.seed);
  const visitorOrder = [...input.visitors].sort((a, b) => b.seed - a.seed);
  const chosen = hostOrder.map((h, i) => gameOf(h, visitorOrder[i], input));
  return { games: chosen, flights: chosen.filter((g) => g.flight).length, totalMiles: chosen.reduce((s, g) => s + (g.miles ?? 0), 0) };
}

/**
 * The bracket for PlayoffBracket: round-2 slots in bracket order (bye seeds 1–8, games hosted by 9–16), with each
 * game's visitor from the pairing. `slot` is the visitor the seeded pairing would have used.
 */
export function fcsBracket(pairing: Pairing, seeds: number, byes: number): SeededBracket {
  const fieldSize = seeds + (seeds - byes);
  // Pairing by geography is the rule here, not a swap, so nothing is marked swapped; only a forced clash is flagged.
  const firstRound = pairing.games
    .map((g) => ({ host: g.host, slot: fieldSize + 1 - g.host, visitor: g.visitor, swapped: false, sameConference: g.conferenceClash }))
    .sort((a, b) => a.host - b.host);
  const slots: SeedSlot[] = bracketOrder(seeds).map((k) => (k <= byes ? { seed: k } : { host: k }));
  return { fieldSize, byes, firstRound, slots, swapped: [] };
}

/** Bye seeds that could meet a conference mate in round 2 (the host or the visitor of the game they face). */
export function roundTwoConferenceFlags(bracket: SeededBracket, conferenceOf: (seed: number) => string | null): { seed: number; opponent: number }[] {
  const games = new Map(bracket.firstRound.map((g) => [g.host, g]));
  const out: { seed: number; opponent: number }[] = [];
  for (let i = 0; i + 1 < bracket.slots.length; i += 2) {
    const [a, b] = [bracket.slots[i], bracket.slots[i + 1]];
    const bye = "seed" in a ? a.seed : "seed" in b ? b.seed : null;
    const other = "host" in a ? a : "host" in b ? b : null;
    if (bye === null || other === null || !("host" in other)) continue;
    const c = conferenceOf(bye);
    if (c === null) continue;
    const g = games.get(other.host)!;
    for (const s of [g.host, g.visitor]) if (conferenceOf(s) === c) out.push({ seed: bye, opponent: s });
  }
  return out;
}
