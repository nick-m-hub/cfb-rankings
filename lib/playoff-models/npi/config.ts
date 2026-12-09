// The NPI Playoff's ("NCAA Hockey" model) tunable numbers, in one place. Pure data, safe to import from client
// components: the page's advanced sliders edit these and the browser recomputes with the same engine.

export interface NpiConfig {
  /** Home-field points taken off a home team's margin (added to an away team's). Neutral sites unchanged. */
  hfa: number;
  /** Points of adjusted margin that move a game's result most of the way from 0.5 toward 0 or 1 (tanh scale). */
  marginScale: number;
  /** Share of a game's value that comes from the result; the rest comes from the opponent's NPI. */
  resultWeight: number;
  /**
   * Share of the result that is simply the outcome (win 1, tie ½, loss 0, as in hockey); the rest is the margin
   * curve. 0 = margin only, 1 = pure hockey (margin ignored).
   */
  winShare: number;
  /** Fixed opponent NPI for every FCS opponent (FCS teams are not rated). */
  fcsRating: number;
  /**
   * Strength of the conference adjustment (see conference.ts): each FBS opponent's NPI gets
   * conferenceWeight · 0.5·tanh(conference offset / marginScale), i.e. what a result by that many points is worth.
   * 0 = pure hockey NPI.
   */
  conferenceWeight: number;
  /**
   * "A win can't hurt" never drops a team's best `minWins` wins: they always count, even below the team's NPI
   * (hockey's minimum-wins dial; D-I men's hockey uses 12 of ~34 games). Only wins beyond them can be left out.
   * 0 = the pure rule, under which an unbeaten team counts only its single best win.
   */
  minWins: number;
  /** Stop iterating once no team's NPI moves by more than this between passes. */
  tolerance: number;
  /** Hard stop on passes. */
  maxPasses: number;
  /**
   * After this many passes the set of wins excluded by "a win can't hurt" is frozen, so the iteration becomes a
   * plain contraction and must converge. In practice it converges long before this (see engine.test.ts).
   */
  freezeAfter: number;
}

/**
 * Defaults (2026-12-08, Nick, from walk-forward backtests 2014–2025 with 2026 held out): result weight 0.5. Margin
 * scale 20 (Nick: blowouts of weak teams shouldn't count for so much; this is a selection system, not a power rating).
 * Scale 40 predicts best (30–60 a plateau), but agreement with our résumé ranking is flat from 20 to 40 (Spearman
 * 0.931–0.932) and falls below 17; 20 costs +0.0046 ± 0.0010 log loss vs 40, the most the sweep allowed (+0.005).
 * Win/loss share 0.75 (Nick, 2026-12-08: NPI is a résumé tool, so a win should count as a win; 2026 UTSA, 11-2 with five
 * close wins, was #60 on margin alone). Sweep 0–1, rule set before running (log loss ≤ all-margin + 0.005) passed
 * only 0 (25% missed by 0.0003); Nick chose 0.75 on purpose. At 0.75: log loss +0.0208 ± 0.0017 vs all-margin,
 * winners 69.9% (71.5%), résumé Spearman 0.980 (0.931), G6 overrating 21 / 13 / 8 points at conference 0 / 0.5 / 1.
 * The numbers below were measured at scale 40 unless noted; at 20 the Group of Five overrating is 19 points with no
 * conference adjustment, 11 at the default 0.5, 5 at 1. Without the
 * conference adjustment Group of Five teams beat power-conference teams 18 points less often than predicted; at
 * full strength (1) it's 8, with equal walk-forward and better bowl and 2026 log loss. Default 0.5 (Nick: closer to
 * résumé than best team): 12, the best walk-forward log loss tested, and agreement with our résumé ranking as high as
 * pure NPI's. 1.5 overcorrects and predicts worse. Fewer past seasons only add noise. Rejected: weighting
 * non-conference games more, rating opponents with a fitted margin model. Minimum wins 3 (2026-12-08, rule set before
 * running: smallest minimum within 1 SE of the best): walk-forward log loss −0.0040 ± 0.0013 vs no minimum, 4–6 no
 * better beyond noise, 2026 and bowls unchanged; counting every win predicts as well but drifts from our résumé rank.
 */
export const NPI_DEFAULTS: NpiConfig = {
  hfa: 2.5,
  marginScale: 20,
  resultWeight: 0.5,
  winShare: 0.75,
  fcsRating: 0.2,
  conferenceWeight: 0.5,
  minWins: 3,
  tolerance: 1e-6,
  maxPasses: 100,
  freezeAfter: 50,
};

/**
 * Conference adjustment fit (conference.ts). The window and skipped seasons are the Coefficient Playoff's; this
 * season's games through the selected week are added as a sixth season (Nick, 2026-12-08: walk-forward log loss
 * −0.0003 ± 0.0003 vs the past seasons alone, G6 bias −0.096 vs −0.106, bowls 0.661 vs 0.659). This season alone was
 * rejected (bowls 0.009–0.012 worse at ridge 3–40). Result weight re-checked with it: 0.5 is the balance point
 * (lower rewards schedule over wins and drifts from résumé, higher brings back the G6 overrating).
 */
export const CONFERENCE_PRIOR = {
  window: 5,
  excludedSeasons: [2020],
  /** Margins capped at this many points. */
  marginCap: 28,
  /** Ridge penalty per (season, conference) column. */
  ridge: 3,
};

export interface NpiFormat {
  /** Teams in the field. */
  fieldSize: number;
  /** Conference champions (highest NPI first) given automatic bids. */
  autoBids: number;
  /** Top seeds that skip the first round. */
  byes: number;
}

/** 24 teams, 6 automatic bids, 8 byes (Nick, 2026-12-08). */
export const HOCKEY_FORMAT: NpiFormat = { fieldSize: 24, autoBids: 6, byes: 8 };

/**
 * Formats the page offers. A format is valid when the teams left after the first round (byes plus first-round
 * winners) is a power of two, so the rest of the bracket is a standard fixed one.
 */
export const FORMAT_CHOICES: NpiFormat[] = [
  HOCKEY_FORMAT,
  { fieldSize: 24, autoBids: 5, byes: 8 },
  { fieldSize: 24, autoBids: 10, byes: 8 },
  { fieldSize: 16, autoBids: 5, byes: 0 },
  { fieldSize: 16, autoBids: 6, byes: 0 },
  { fieldSize: 12, autoBids: 5, byes: 4 },
  { fieldSize: 12, autoBids: 6, byes: 4 },
  { fieldSize: 32, autoBids: 10, byes: 0 },
];

/** Slider ranges for the page's advanced panel. */
export const NPI_SLIDERS: { key: "hfa" | "marginScale" | "resultWeight" | "fcsRating" | "conferenceWeight" | "minWins" | "winShare"; label: string; min: number; max: number; step: number; format: (v: number) => string }[] = [
  { key: "hfa", label: "Home-field points", min: 0, max: 6, step: 0.5, format: (v) => v.toFixed(1) },
  { key: "marginScale", label: "Margin scale (points)", min: 5, max: 80, step: 1, format: (v) => String(v) },
  { key: "winShare", label: "Win/loss share of the result", min: 0, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
  { key: "resultWeight", label: "Result weight", min: 0.3, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
  { key: "fcsRating", label: "FCS opponent NPI", min: 0, max: 0.5, step: 0.01, format: (v) => v.toFixed(2) },
  { key: "conferenceWeight", label: "Conference adjustment", min: 0, max: 2, step: 0.1, format: (v) => (v === 0 ? "Off" : `${Math.round(v * 100)}%`) },
  { key: "minWins", label: "Wins that always count", min: 0, max: 8, step: 1, format: (v) => (v === 0 ? "None" : String(v)) },
];

/** Teams on each side of the cut line in the bubble view. */
export const BUBBLE_SIZE = 4;

/** NPI-vs-committee rank gaps at least this large are highlighted. */
export const COMMITTEE_GAP = 5;
