// PSI 24 ("No Committee") playoff model: every tunable number in one place. Pure data, safe to import from client
// components: the page's controls edit a PsiConfig and the browser reruns the same pure engine.

/** Rating models the power panel can use. "Open SRS" is ours (open-srs.ts); the rest are CFBD systems by name. */
export const PANEL_MODELS = ["SP+", "FPI", "Elo", "SRS", "Open SRS", "CORE"] as const;
export type PanelModel = (typeof PANEL_MODELS)[number];

/** CFBD systems stored in `ratings` that the panel reads (all higher-is-better). */
export const CFBD_PANEL: readonly Exclude<PanelModel, "Open SRS">[] = ["SP+", "FPI", "Elo", "SRS", "CORE"];

export const PANEL_LABELS: Record<PanelModel, string> = {
  "SP+": "SP+",
  FPI: "FPI",
  Elo: "Elo",
  SRS: "CFBD SRS",
  "Open SRS": "Open SRS",
  CORE: "CORE",
};

export type FieldSize = 16 | 24 | 32;

/** Top seeds that skip round 1, per field size (only 24 has byes: 8 byes + 8 round-1 winners = 16). */
export const BYES: Record<FieldSize, number> = { 16: 0, 24: 8, 32: 0 };
export const FIELD_SIZES: FieldSize[] = [16, 24, 32];

export interface PsiConfig {
  /** Résumé weight w_r (0–1); power weight w_p = 1 − w_r. */
  resumeWeight: number;
  /** Highest-PSI conference champions guaranteed a spot (0–10). */
  championBids: number;
  fieldSize: FieldSize;
  /** Round-1 conference-avoidance swaps. */
  avoidConference: boolean;
  /** Power panel models to use (those with data for the week; Open SRS always has data). */
  models: PanelModel[];
  /** Open SRS: each game's margin is capped at ± this many points. */
  marginCap: number;
  /** Open SRS ridge penalty (keeps the system identifiable). */
  ridge: number;
  /** SOR: SD in points of the normal curve that turns a rating gap into a win chance. */
  sorSd: number;
  /**
   * SOR benchmark: the power_pts of this-best FBS team. 24 = the last team in a 24-team field (Nick, 2026-12-08;
   * the spec's 12th was moved for the same reason as the Resume Model's). 2026 at 12 vs 24: one at-large spot
   * changed (LSU out, Arizona in), a few seeds swapped, same champion bids.
   */
  benchmarkRank: number;
  /** A team needs at least this many panel models to get a power score. */
  minModels: number;
  /** Conference avoidance: farthest seed distance a team may be moved. */
  maxSwapDistance: number;
}

export const PSI_DEFAULTS: PsiConfig = {
  resumeWeight: 0.6,
  championBids: 6,
  fieldSize: 24,
  avoidConference: true,
  models: ["SP+", "FPI", "Elo", "SRS", "Open SRS", "CORE"],
  marginCap: 24,
  ridge: 0.01,
  sorSd: 14,
  benchmarkRank: 24,
  minModels: 3,
  maxSwapDistance: 3,
};

/** SOR values are clamped to at least this before −log10. */
export const SOR_FLOOR = 1e-6;

/** Teams on each side of the cut line in the bubble view. */
export const BUBBLE_SIZE = 4;

/** Rows in the table before "show all". */
export const TABLE_PREVIEW = 40;
