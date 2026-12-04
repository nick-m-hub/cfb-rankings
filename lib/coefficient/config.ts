// The Conference Coefficient Playoff's tunable numbers, in one place. Scoring and the coefficient are shared by
// every format; each playoff format (12 or 24 teams) has its own bid table, spots and byes. The page's sliders
// edit `points`. Pure data, safe to import from client components.

export interface CoefficientPoints {
  /** Win over an FBS team from another conference, or an independent. */
  fbsWin: number;
  /** Win over an FCS team. */
  fcsWin: number;
  /** Extra for beating a team whose conference ranked higher (by coefficient) entering that season. */
  upsetBonus: number;
  /** Extra for winning a non-CFP bowl. */
  bowlWin: number;
  /** Once per season for playing in the CFP. CFP games score only `cfpBerth` and `cfpWin`. */
  cfpBerth: number;
  /** Each CFP win. */
  cfpWin: number;
}

/** Scoring and coefficient rules, shared by every format. */
export interface ScoringConfig {
  points: CoefficientPoints;
  /** Seasons summed into a coefficient: season Y uses the `window` seasons before Y, skipping `excludedSeasons`. */
  window: number;
  /** Conferences with fewer FBS members than this are treated as independents. */
  minConferenceSize: number;
  /**
   * Seasons left out of every coefficient (and so of every Performance Spot); windows reach back past them to
   * keep `window` seasons. 2020 (Nick, 2026-12-03): COVID-shortened, conference-only schedules for many teams.
   */
  excludedSeasons: number[];
}

/** A bye seed: the team finishing `finish` (1 = champion, 2 = runner-up) in the conference ranked `rank`. */
export interface ByeSlot {
  rank: number;
  finish: number;
}

export type FormatId = "12" | "24";

export interface FormatConfig {
  id: FormatId;
  /** Field size: rank bids + Performance Spots + Champions Path spots. */
  size: number;
  /** Bids by conference coefficient rank (index 0 = rank 1). The best independent challenges the last of these. */
  bidsByRank: number[];
  /** Extra bids, one each, to this many conferences with the best single-season scores (see `performanceBasis`). */
  performanceSpots: number;
  /**
   * Which season's score decides the Performance Spots. "lastSeason": the newest counted season's full score.
   * "currentSeason": this season's regular-season non-conference points per member (FBS wins + upset bonus), so
   * the spots are won on the field (Nick, 2026-12-04, 24-team format).
   */
  performanceBasis: "lastSeason" | "currentSeason";
  /**
   * When a conference with no rank bid wins a Performance Spot: true sends its runner-up through the spot and keeps
   * its champion in the Champions Path (Nick, 2026-12-04, 24-team), so the spot is a real extra bid and the pool
   * never shrinks; false sends the champion through the spot.
   */
  bidlessPerformanceToRunnerUp: boolean;
  /** Spots for champions of conferences without a bid. */
  championsPathSpots: number;
  /** With a play-in, the last Champions Path spot is a game between the top remaining two (higher ranked presumed). */
  championsPathPlayIn: boolean;
  /** Bye seeds in seed order. Seeds after these go by conference rank, then finish. */
  byeSlots: ByeSlot[];
}

export const DEFAULT_POINTS: CoefficientPoints = {
  fbsWin: 2,
  fcsWin: 0,
  upsetBonus: 1,
  bowlWin: 1,
  cfpBerth: 2,
  cfpWin: 2,
};

export const SCORING_CONFIG: ScoringConfig = {
  points: DEFAULT_POINTS,
  window: 5,
  minConferenceSize: 8,
  excludedSeasons: [2020],
};

const champions = (ranks: number[]): ByeSlot[] => ranks.map((rank) => ({ rank, finish: 1 }));
const runnersUp = (ranks: number[]): ByeSlot[] => ranks.map((rank) => ({ rank, finish: 2 }));

export const FORMAT_12: FormatConfig = {
  id: "12",
  size: 12,
  bidsByRank: [3, 3, 2, 1, 1],
  performanceSpots: 1,
  performanceBasis: "lastSeason",
  bidlessPerformanceToRunnerUp: false,
  championsPathSpots: 1,
  championsPathPlayIn: true,
  byeSlots: champions([1, 2, 3, 4]),
};

export const FORMAT_24: FormatConfig = {
  id: "24",
  size: 24,
  bidsByRank: [5, 5, 3, 3, 2, 1, 1],
  performanceSpots: 2,
  performanceBasis: "currentSeason",
  bidlessPerformanceToRunnerUp: true,
  championsPathSpots: 2,
  championsPathPlayIn: false,
  byeSlots: [...champions([1, 2, 3, 4, 5]), ...runnersUp([1, 2, 3])],
};

export const FORMATS: Record<FormatId, FormatConfig> = { "12": FORMAT_12, "24": FORMAT_24 };

/** The page's format with no `?format=` (Nick, 2026-12-04: 24 teams; was 12). */
export const DEFAULT_FORMAT: FormatId = "24";

/** A `?format=` value as a format id; anything unrecognized means the default. */
export const parseFormat = (v: string | null | undefined): FormatId => (v === "12" || v === "24" ? v : DEFAULT_FORMAT);

/** How CFBD/team_seasons labels FBS independents. Teams with a null conference are independents too. */
export const INDEPENDENT_LABEL = "FBS Independents";

/** First season with stored games. The coefficient is complete (all `window` seasons) from FIRST_SEASON + window. */
export const FIRST_DATA_SEASON = 2014;
/** The CFP had four teams through 2023 and twelve from 2024. */
export const TWELVE_TEAM_FROM = 2024;
