// The season-ending playoff in the promotion replay (Nick, 2026-12-22). Results pick the field: the best teams of the
// Premier, then the best résumés left in any league. Byes go by résumé, so a week off is earned; the other seeds go by
// strength, so first-round matchups are fair. Pure; the page reruns it as the swaps slider moves the leagues.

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

export function buildPlayoff({ divisions }: SeasonResult, strength: Strength | null | undefined): Playoff {
  const { premierSpots, openSpots, byes } = PLAYOFF;
  const byResume = (a: DivisionRow, b: DivisionRow) => a.nationalRank - b.nationalRank;
  const premier = divisions[0].slice(0, premierSpots);
  const rest = [...divisions[0].slice(premierSpots), ...divisions.slice(1).flat()].sort(byResume);
  const open = rest.slice(0, openSpots);

  // Without ratings (or for an unrated team) seeding falls back to résumé.
  const s = (r: DivisionRow) => strength?.[r.teamId] ?? -Infinity;
  const byStrength = (a: DivisionRow, b: DivisionRow) => (s(a) === s(b) ? byResume(a, b) : s(b) - s(a));
  const rated = divisions.flat().filter((r) => strength?.[r.teamId] !== undefined).sort(byStrength);

  const field = [...premier, ...open].sort(byResume);
  const seeded = [...field.slice(0, byes), ...field.slice(byes).sort(byStrength)];
  return {
    field: seeded,
    open,
    firstOut: rest.slice(openSpots, openSpots + PLAYOFF.firstOut),
    // Leagues replace conferences here, so conference games aren't avoided or flagged.
    bracket: buildSeededBracket(premierSpots + openSpots, byes, () => null, { avoid: false, maxDistance: 0 }),
    strengthRank: new Map(rated.map((r, i) => [r.teamId, i + 1])),
  };
}
