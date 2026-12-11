// Selection Sunday Playoff: every tunable number in one place. Pure data, safe to import from client components: the
// page's controls edit a BasketballConfig and the browser reruns the same pure engine. Spec: docs/basketball_spec.md.

export type FieldMode = "first-four" | "plain";

export const FIELD_MODES: { value: FieldMode; label: string }[] = [
  { value: "first-four", label: "24 + First Four" },
  { value: "plain", label: "24, no First Four" },
];

/** The team sheet's four computer metrics (two results, two predictive), besides NET itself. */
export const METRICS = ["resume", "sor", "best", "srs"] as const;
export type Metric = (typeof METRICS)[number];

export const METRIC_KIND: Record<Metric, "results" | "predictive"> = {
  resume: "results",
  sor: "results",
  best: "predictive",
  srs: "predictive",
};

export const METRIC_LABELS: Record<Metric, string> = {
  resume: "Résumé",
  sor: "SOR",
  best: "Best Team",
  srs: "Open SRS",
};

/** What each stand-in replaces on the basketball team sheet. */
export const METRIC_STANDS_FOR: Record<Metric, string> = {
  resume: "WAB (wins above bubble)",
  sor: "ESPN's strength of record",
  best: "KenPom / BPI",
  srs: "Torvik",
};

export interface BasketballConfig {
  fieldMode: FieldMode;
  /** Weights of the four parts of the committee score (normalized; 0 drops a part). */
  netWeight: number;
  resultsWeight: number;
  predictiveWeight: number;
  quadrantWeight: number;
  /** NET = share · z(Resume Model) + (1 − share) · z(Open SRS): the results half and the efficiency half. */
  netResultsShare: number;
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
 * Decided 2026-12-11 (Nick; docs/basketball_spec.md): a football NET (half Resume Model, half Open SRS), quadrants
 * from NET by site, and a committee order that averages NET rank, the team sheet's results and predictive metrics and
 * the quadrant record, evenly. Open SRS and SOR settings are PSI's.
 */
export const BASKETBALL_DEFAULTS: BasketballConfig = {
  fieldMode: "first-four",
  netWeight: 1,
  resultsWeight: 1,
  predictiveWeight: 1,
  quadrantWeight: 1,
  netResultsShare: 0.5,
  marginCap: 24,
  ridge: 0.01,
  sorSd: 14,
  benchmarkRank: 24,
};

/**
 * Basketball's quadrant cutoffs (NET rank of the opponent, by site), out of the 364 Division I teams. Scaled to the
 * season's FBS count, so with 136 teams Q1 is top 11 at home, top 19 neutral, top 28 away.
 */
export const D1_TEAMS = 364;
export const QUADRANT_CUTOFFS = {
  home: [30, 75, 160],
  neutral: [50, 100, 200],
  away: [75, 135, 240],
} as const;

/**
 * Quadrant score (the team sheet's "Q1 wins / bad losses" read): points per win in Q1 / Q2 and per loss in Q3 / Q4.
 * Q1 losses and Q3–Q4 wins are expected and count nothing; a Q4 loss is the worst result on a sheet.
 */
export const QUADRANT_POINTS = { q1Win: 1, q2Win: 0.5, q3Loss: -1, q4Loss: -2 };

/** Teams in the bracket (both modes); the First Four adds 4 more, who play into 2 slots. */
export const BRACKET_TEAMS = 24;
export const FIRST_FOUR_TEAMS = 4 * 2;
export const REGIONS = ["East", "South", "Midwest", "West"] as const;
/** Seed lines per region (1–6; 1 and 2 get byes, then 3 v 6 and 4 v 5). */
export const LINES = 6;
/** Lines whose top four teams from one conference must be in different regions (basketball: lines 1–4 of 16). */
export const SEPARATE_LINES = 2;

/** Teams on each side of the cut line in the bubble view. */
export const BUBBLE_SIZE = 4;

/** Rows in the table before "show all". */
export const TABLE_PREVIEW = 40;

/** Committee-vs-ours rank gaps at least this large are highlighted. */
export const COMMITTEE_GAP = 5;
