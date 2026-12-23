// The season-ending playoffs in the promotion replays (Nick, 2026-12-22). Results pick the field: 20 teams that finished high enough
// in the upper tier, then the best résumés left anywhere. Byes go by résumé, so a week off is earned; the other seeds go by
// strength, so first-round matchups are fair. Pure; the pages rerun it as the swaps slider moves teams.

import { buildSeededBracket, type SeededBracket } from "../playoff-models/shared/bracket";
import { PLAYOFF } from "./config";
import type { DivisionRow, SeasonResult } from "./engine";

/** Median z-score of the outside ratings per team; higher is stronger. */
export type Strength = Record<number, number>;

export interface Playoff {
  /** Seed order: field[0] is the #1 seed. */
  field: DivisionRow[];
  /** The open spots, best résumé first. */
  open: DivisionRow[];
  /** Best résumés left out, best first. */
  firstOut: DivisionRow[];
  bracket: SeededBracket;
  /** Rank by strength among every rated FBS team. Empty when the ratings aren't available. */
  strengthRank: Map<number, number>;
}

/** National Leagues: the Premier's best get the guaranteed spots. */
export function buildPlayoff({ divisions }: SeasonResult, strength: Strength | null | undefined): Playoff {
  return seedPlayoff(divisions[0].slice(0, PLAYOFF.premierSpots), divisions.flat(), strength);
}

/** `guaranteed` teams plus the best résumés among the rest of `all` (every FBS team). */
export function seedPlayoff(guaranteed: readonly DivisionRow[], all: readonly DivisionRow[], strength: Strength | null | undefined): Playoff {
  const { openSpots, byes } = PLAYOFF;
  const byResume = (a: DivisionRow, b: DivisionRow) => a.nationalRank - b.nationalRank;
  const inAlready = new Set(guaranteed.map((r) => r.teamId));
  const rest = all.filter((r) => !inAlready.has(r.teamId)).sort(byResume);
  const open = rest.slice(0, openSpots);

  // Without ratings (or for an unrated team) seeding falls back to résumé.
  const s = (r: DivisionRow) => strength?.[r.teamId] ?? -Infinity;
  const byStrength = (a: DivisionRow, b: DivisionRow) => (s(a) === s(b) ? byResume(a, b) : s(b) - s(a));
  const rated = all.filter((r) => strength?.[r.teamId] !== undefined).sort(byStrength);

  const field = [...guaranteed, ...open].sort(byResume);
  const seeded = [...field.slice(0, byes), ...field.slice(byes).sort(byStrength)];
  return {
    field: seeded,
    open,
    firstOut: rest.slice(openSpots, openSpots + PLAYOFF.firstOut),
    // These tiers replace real conferences, so real conference games aren't avoided or flagged.
    bracket: buildSeededBracket(guaranteed.length + openSpots, byes, () => null, { avoid: false, maxDistance: 0 }),
    strengthRank: new Map(rated.map((r, i) => [r.teamId, i + 1])),
  };
}
