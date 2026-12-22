// Seeded bracket (PSI 24, Pairwise): round-1 pairs by seed (9v24 … 16v17 in the 24-team field, higher seed hosts), an optional
// round-1 conference-avoidance pass, then a fixed bracket by slot (1 meets the 16/17 slot winner, 8 the 9/24
// slot winner, …), never reseeded. Pure.
//
// Conference avoidance (round 1 only): walk the games from the best host seed down. If both teams share a
// conference (independents never clash), swap the visiting team with the nearest other visiting seed whose swap
// creates no new same-conference game: smallest seed distance first, moving the team down (to a higher seed
// number) before up, at most `maxDistance` seeds. If none works, the game stays and is flagged. A swapped team
// keeps its seed but plays in its new slot, and the slot decides its round-2 opponent.

import { firstRoundPairs } from "../../coefficient/engine";
import { bracketOrder } from "../npi/select";

export interface R1Game {
  /** Host seed (also the slot's id). */
  host: number;
  /** The visiting seed this slot was drawn for (9v24 → 24). */
  slot: number;
  /** The seed actually placed here (differs from `slot` after a swap). */
  visitor: number;
  swapped: boolean;
  /** Same-conference game left in place (no valid swap). */
  sameConference: boolean;
}

/** A round-2 slot: a bye seed, or the winner of the round-1 game hosted by `host`. */
export type SeedSlot = { seed: number } | { host: number };

export interface SeededBracket {
  fieldSize: number;
  byes: number;
  /** Round-1 games in host-seed order. */
  firstRound: R1Game[];
  /** Round-2 slots in bracket order; consecutive pairs meet, then winners of consecutive games, and so on. */
  slots: SeedSlot[];
  /** Seeds moved by conference avoidance. */
  swapped: number[];
}

/** A seed's conference, or both teams' conferences for a line a play-in game will fill (either could clash). */
export type LineConference = string | null | readonly (string | null)[];

function sharesConference(a: LineConference, b: LineConference): boolean {
  const list = (c: LineConference) => (typeof c === "string" || c === null ? [c] : c);
  return list(a).some((c) => c !== null && list(b).includes(c));
}

export function avoidConference(
  pairs: readonly [number, number][],
  conferenceOf: (seed: number) => LineConference,
  maxDistance: number,
): { placed: Map<number, number>; unresolved: Set<number> } {
  const placed = new Map(pairs.map(([, lo]) => [lo, lo])); // slot -> seed placed there
  const hostOf = new Map(pairs.map(([hi, lo]) => [lo, hi]));
  const slotOf = (seed: number) => [...placed].find(([, s]) => s === seed)?.[0];
  const clash = (a: number, b: number) => sharesConference(conferenceOf(a), conferenceOf(b));
  const unresolved = new Set<number>();
  for (const [hi, slot] of [...pairs].sort((a, b) => a[0] - b[0])) {
    const team = placed.get(slot)!;
    if (!clash(hi, team)) continue;
    let done = false;
    for (let d = 1; d <= maxDistance && !done; d++) {
      for (const other of [team + d, team - d]) {
        const otherSlot = slotOf(other);
        if (otherSlot === undefined || otherSlot === slot) continue;
        const otherHost = hostOf.get(otherSlot)!;
        const wasClash = clash(otherHost, other);
        if (clash(hi, other)) continue;
        if (clash(otherHost, team) && !wasClash) continue;
        placed.set(slot, other);
        placed.set(otherSlot, team);
        done = true;
        break;
      }
    }
    if (!done) unresolved.add(hi);
  }
  // A later swap can't create a clash, but report any still left (including ones moved into place before).
  for (const [lo, hi] of hostOf) if (clash(hi, placed.get(lo)!)) unresolved.add(hi);
  return { placed, unresolved };
}

export function buildSeededBracket(
  fieldSize: number,
  byes: number,
  conferenceOf: (seed: number) => LineConference,
  opts: { avoid: boolean; maxDistance: number },
): SeededBracket {
  const pairs = firstRoundPairs(fieldSize, byes);
  const nSlots = byes + pairs.length;
  if ((fieldSize - byes) % 2 !== 0 || (nSlots & (nSlots - 1)) !== 0) throw new Error(`invalid bracket: ${fieldSize} teams, ${byes} byes`);
  const { placed, unresolved } = opts.avoid
    ? avoidConference(pairs, conferenceOf, opts.maxDistance)
    : { placed: new Map(pairs.map(([, lo]) => [lo, lo])), unresolved: new Set<number>() };
  const firstRound: R1Game[] = pairs.map(([hi, lo]) => {
    const visitor = placed.get(lo)!;
    return { host: hi, slot: lo, visitor, swapped: visitor !== lo, sameConference: unresolved.has(hi) || sharesConference(conferenceOf(hi), conferenceOf(visitor)) };
  });
  const slots: SeedSlot[] = bracketOrder(nSlots).map((k) => (k <= byes ? { seed: k } : { host: k }));
  return { fieldSize, byes, firstRound, slots, swapped: firstRound.filter((g) => g.swapped).map((g) => g.visitor) };
}

/** The slots split into four quadrants (bracket order), e.g. 1/8, 4/5, 2/7, 3/6 in the 24-team field. */
export function quadrants(slots: readonly SeedSlot[]): SeedSlot[][] {
  const size = slots.length / 4;
  return [0, 1, 2, 3].map((q) => slots.slice(q * size, (q + 1) * size));
}

/** Round-2 slots with each first-round slot replaced by its game, for drawing. */
export function drawnSlots(b: SeededBracket): ({ seed: number } | R1Game)[] {
  const games = new Map(b.firstRound.map((g) => [g.host, g]));
  return b.slots.map((s) => ("seed" in s ? s : games.get(s.host)!));
}
