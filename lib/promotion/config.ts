// National Leagues (promotion and relegation): the rules' numbers, in one place. Decisions and reasons are in
// docs/promotion_spec.md. Pure data, client-safe.

/**
 * What readers see, top first (Nick, 2026-12-22). Never "Division" on the page: Division I, II and III already mean
 * something else in college sports. The code still says `division` for the 0-based index into this list.
 */
export const LEAGUE_NAMES = ["Premier", "Championship", "League One", "League Two"] as const;
/** For the history chart's axis. */
export const LEAGUE_SHORT = ["PL", "CH", "L1", "L2"] as const;

/** Teams in every league but the last, which holds everyone else (36 teams in 2026). */
export const DIVISION_SIZES: readonly number[] = [34, 34, 34];

/** Teams promoted and relegated at each boundary every season (Nick, 2026-12-22). */
export const DEFAULT_SWAPS = 6;
export const MIN_SWAPS = 1;
export const MAX_SWAPS = 8;

/** First season played in the leagues; they are set by the final ratings of the season before. */
export const START_SEASON = 2014;

/** Seasons with no table and no movement. 2020: COVID schedules ran from 2 to 12 games. */
export const FROZEN_SEASONS: readonly number[] = [2020];

/** The season-ending playoff (playoff.ts): Premier teams in, open spots for the best résumés left, first-round byes. */
export const PLAYOFF = { premierSpots: 20, openSpots: 4, byes: 8, firstOut: 4 } as const;
/** First season whose outside ratings were saved week by week; earlier ones are mostly end-of-season values. */
export const FIRST_SNAPSHOT_SEASON = 2026;

export interface SwapRange {
  min: number;
  max: number;
  default: number;
}
export const LEAGUE_SWAPS: SwapRange = { min: MIN_SWAPS, max: MAX_SWAPS, default: DEFAULT_SWAPS };

/** A `?swaps=` value; anything missing or out of range means the default. */
export function parseSwaps(v: string | null | undefined, range: SwapRange = LEAGUE_SWAPS): number {
  const n = v ? Number(v) : NaN;
  return Number.isInteger(n) && n >= range.min && n <= range.max ? n : range.default;
}
