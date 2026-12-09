// One call from a season's games to a rated, selected, seeded field. Shared by the page (in the browser) and
// scripts/npi-field.ts. Pure.

import type { CGame } from "../../coefficient/engine";
import { HOCKEY_FORMAT, NPI_DEFAULTS, type NpiConfig, type NpiFormat } from "./config";
import { computeNpi, type NpiResult } from "./engine";
import { selectField, type NpiSelection } from "./select";

/** Regular-season weeks with a completed game (title games included; bowls and the CFP never count), ascending. */
export function regularWeeks(games: readonly CGame[]): number[] {
  return [...new Set(games.filter((g) => !g.post).map((g) => g.w))].sort((a, b) => a - b);
}

export interface NpiPlayoffInput {
  /** Every completed game of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Count games through this stored week. */
  week: number;
  /** The season's last regular-season week (its title-game week once the season is over). */
  lastRegularWeek: number;
  config?: NpiConfig;
  format?: NpiFormat;
  overrides?: Readonly<Record<string, number>>;
  /** Conference adjustment offsets in points per FBS team (conference.ts); omitted = no adjustment. */
  conferenceOffsets?: ReadonlyMap<number, number>;
  log?: (msg: string) => void;
}

export interface NpiPlayoff {
  result: NpiResult;
  selection: NpiSelection;
}

export function runNpiPlayoff(input: NpiPlayoffInput): NpiPlayoff {
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = new Set(input.fbs.map(([id]) => id));
  const result = computeNpi(games, fbsIds, input.config ?? NPI_DEFAULTS, input.log, input.conferenceOffsets);
  const selection = selectField({
    games,
    seasonGames: regular,
    fbs: input.fbs,
    npi: result.npi,
    format: input.format ?? HOCKEY_FORMAT,
    seasonComplete: input.week >= input.lastRegularWeek,
    overrides: input.overrides,
  });
  return { result, selection };
}
