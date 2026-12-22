// Bubble Playoff: wins above bubble picks the field, a panel of computer ratings seeds it. Every tunable number in one
// place. Pure data, safe to import from client components: the page's controls edit a WabConfig and the browser reruns
// the same pure engine.

import { PSI_DEFAULTS } from "../psi/config";

/** 24 = the bracket itself; 28 = four extra teams visit the last four in, on Army–Navy day. */
export type WabFieldSize = 24 | 28;
export const FIELD_SIZES: WabFieldSize[] = [24, 28];

/** Lines in the bracket for either field size. */
export const BRACKET_SIZE = 24;
/** Top seeds that skip round 1. */
export const BYES = 8;

/** How the panel's z-scores become one power score. */
export type SeedBy = "median" | "mean";

export interface WabConfig {
  fieldSize: WabFieldSize;
  /** Conference champions guaranteed a spot (the highest by WAB). More can still get in at-large. */
  championBids: number;
  seedBy: SeedBy;
  /** Swap visitors to avoid conference games in the play-in and round 1. */
  avoidConference: boolean;
}

export const WAB_DEFAULTS: WabConfig = {
  fieldSize: 24,
  championBids: 6,
  seedBy: "median",
  avoidConference: true,
};

/** The seeding panel is PSI 24's: same models, same Open SRS settings, same minimum. */
export const PANEL = PSI_DEFAULTS;

/** CFBD team ids, to find the Army–Navy game. */
export const ARMY_CFBD_ID = 349;
export const NAVY_CFBD_ID = 2426;

/** Rows in the table before "show all". */
export const TABLE_PREVIEW = 40;
