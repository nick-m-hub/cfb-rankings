// FCS Selection Playoff: every tunable number in one place. Pure data, safe to import from client components: the
// page's controls edit an FcsConfig and the browser reruns the same pure engine. Spec: docs/fcs_spec.md.

/** The four panel metrics, standing in for the FCS committee's KPI, ESPN results metric, Massey and ESPN FPI. */
export const METRICS = ["resume", "sor", "massey", "bestNoPrior"] as const;
export type Metric = (typeof METRICS)[number];

export const METRIC_KIND: Record<Metric, "results" | "predictive"> = {
  resume: "results",
  sor: "results",
  massey: "predictive",
  bestNoPrior: "predictive",
};

export const METRIC_LABELS: Record<Metric, string> = {
  resume: "Résumé",
  sor: "SOR",
  massey: "Open SRS",
  bestNoPrior: "Best (no prior)",
};

/** What each stand-in replaces on the FCS committee's panel. */
export const METRIC_STANDS_FOR: Record<Metric, string> = {
  resume: "KPI",
  sor: "ESPN's results metric",
  massey: "Massey",
  bestNoPrior: "ESPN FPI",
};

export interface FcsConfig {
  /** FBS wins an at-large team needs at the end of the regular season (FCS wins don't count). */
  minFbsWins: number;
  /** Games between stadiums farther apart than this (great-circle miles) count as flights. */
  flightMiles: number;
  /** Weight of the two results metrics in the average rank (the two predictive ones get 1 − this). */
  resultsWeight: number;
  /** Open SRS: margins capped at ± this many points. */
  marginCap: number;
  /** Open SRS ridge penalty. */
  ridge: number;
  /** SOR: SD in points of the normal curve that turns a rating gap into a win chance. */
  sorSd: number;
  /** SOR benchmark: the Open SRS rating of this-best FBS team (the last team in a 24-team field). */
  benchmarkRank: number;
}

/**
 * Decided 2026-12-11 (Nick; docs/fcs_spec.md): every conference champion gets a bid; at-large teams need 7 FBS wins
 * (6-win teams only fill spots the 7-win pool leaves empty); committee order = average rank of the four metrics, results
 * and predictive weighted evenly like the FCS's two-and-two; flights over 400 miles (the NCAA ground-travel line).
 * Open SRS and SOR settings are PSI's.
 */
export const FCS_DEFAULTS: FcsConfig = {
  minFbsWins: 7,
  flightMiles: 400,
  resultsWeight: 0.5,
  marginCap: 24,
  ridge: 0.01,
  sorSd: 14,
  benchmarkRank: 24,
};

export const FIELD_SIZE = 24;
/** Seeded teams; seeds 1–BYES skip round 1, the rest host it. */
export const SEEDS = 16;
export const BYES = 8;

/** Regular-season games a team's FBS-win minimum is stated for; earlier in the season it's prorated (see engine.ts). */
export const SEASON_GAMES = 12;

/** Teams on each side of the cut line in the bubble view. */
export const BUBBLE_SIZE = 4;

/** Rows in the table before "show all". */
export const TABLE_PREVIEW = 40;

/** Committee-vs-ours rank gaps at least this large are highlighted. */
export const COMMITTEE_GAP = 5;
