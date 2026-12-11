// Pairwise Playoff: every tunable number in one place. Pure data, safe to import from client components: the page's
// controls edit a PairwiseConfig and the browser reruns the same pure engine. Spec: docs/pairwise_spec.md.

export type FieldSize = 16 | 24 | 32;

/** Top seeds that skip round 1, per field size (only 24 has byes: 8 byes + 8 round-1 winners = 16). */
export const BYES: Record<FieldSize, number> = { 16: 0, 24: 8, 32: 0 };
export const FIELD_SIZES: FieldSize[] = [16, 24, 32];

export interface PairwiseConfig {
  /** Points to the team with the higher résumé score. */
  ratingPoints: number;
  /** Points per head-to-head win (a scoreboard tie gives half to each). */
  h2hPoints: number;
  /** Points to the better win % against common opponents. */
  commonPoints: number;
  /** Points to the better win % against quality opponents. */
  qualityPoints: number;
  /** Fewer common opponents than this and nobody gets the common-opponents point. */
  minCommon: number;
  /** Quality opponents: the top this-many FBS teams by résumé score, at 136 FBS teams (scaled to the season's count). */
  qualityN: number;
  /** Decided games each team needs vs quality opponents (the pair excluded) for the quality point. */
  minQuality: number;
  /**
   * Only the top this-many FBS teams by résumé score are compared (scaled like qualityN); everyone else ranks below
   * them in résumé order. Null = every FBS team.
   */
  poolN: number | null;
  fieldSize: FieldSize;
  /** Best-ranked conference champions guaranteed a spot (0–10). */
  championBids: number;
  /** Round-1 conference-avoidance swaps. */
  avoidConference: boolean;
  /** Conference avoidance: farthest seed distance a team may be moved. */
  maxSwapDistance: number;
}

/**
 * Decided 2026-12-10 (Nick; docs/pairwise_spec.md): rating = Resume Model score; head-to-head 2 points a win (the
 * winner takes the comparison unless the other team wins more of common opponents and quality record: one more is a
 * tie, both a loss; equal points are half a win each since 2026-12-11); quality = win % vs the top 40 (2+ games each); the top 40 by résumé score
 * compared (pool adopted 2026-12-11; every FBS team before); 24 teams, 6 champion bids, 8 byes, PSI's round-1 conference avoidance.
 */
export const PAIRWISE_DEFAULTS: PairwiseConfig = {
  ratingPoints: 1,
  h2hPoints: 2,
  commonPoints: 1,
  qualityPoints: 1,
  minCommon: 2,
  qualityN: 40,
  minQuality: 2,
  poolN: 40,
  fieldSize: 24,
  championBids: 6,
  avoidConference: true,
  maxSwapDistance: 3,
};

/** FBS size the quality cutoff is stated at (same reference as the quadrant bands). */
export const QUALITY_REFERENCE_FBS = 136;

/** Teams compared on each side of a team in the comparisons view. */
export const NEIGHBORS = 10;

/** Cycles are looked for among this many top-ranked teams. */
export const CYCLE_POOL = 30;

/** At most this many cycles are listed. */
export const MAX_CYCLES = 5;

/** Rows in the table before "show all". */
export const TABLE_PREVIEW = 40;

/** Pairwise-vs-committee rank gaps at least this large are highlighted. */
export const COMMITTEE_GAP = 5;
