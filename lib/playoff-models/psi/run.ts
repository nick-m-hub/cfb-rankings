// One call from a season's games and ratings to a rated, selected, seeded and bracketed PSI field. Shared by the
// page (in the browser) and scripts/psi-field.ts. Pure.

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";
import { buildSeededBracket, type SeededBracket } from "../shared/bracket";
import { BYES, PSI_DEFAULTS, type PanelModel, type PsiConfig } from "./config";
import { computePsi, type PsiResult } from "./psi";
import { championOverrides, selectSeededField, type SeededSelection } from "../shared/select";

export { championOverrides, regularWeeks };

export interface PsiPlayoffInput {
  /** Completed games of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Count games through this stored week. */
  week: number;
  /** The season's last regular-season week. */
  lastRegularWeek: number;
  ratings: ReadonlyMap<PanelModel, ReadonlyMap<number, number>>;
  cfbdIds: ReadonlyMap<number, number | null>;
  config?: PsiConfig;
  /** Conference -> team id (already resolved from CFBD ids). */
  overrides?: Readonly<Record<string, number>>;
}

export interface PsiPlayoff {
  psi: PsiResult;
  selection: SeededSelection;
  bracket: SeededBracket | null;
  config: PsiConfig;
}

export function runPsiPlayoff(input: PsiPlayoffInput): PsiPlayoff {
  const config = input.config ?? PSI_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = input.fbs.map(([id]) => id);
  const psi = computePsi({ games, fbsIds, ratings: input.ratings, cfbdIds: input.cfbdIds, config });
  const order = psi.rows.filter((r) => r.rank !== null).map((r) => r.teamId);
  const selection = selectSeededField({
    games,
    seasonGames: regular,
    fbs: input.fbs,
    order,
    fieldSize: config.fieldSize,
    championBids: config.championBids,
    seasonComplete: input.week >= input.lastRegularWeek,
    overrides: input.overrides,
  });
  // No bracket until enough teams are rated to fill the field (e.g. too few panel models checked).
  const bySeed = (seed: number) => selection.field[seed - 1];
  const bracket =
    selection.field.length === config.fieldSize
      ? buildSeededBracket(config.fieldSize, BYES[config.fieldSize], (seed) => selection.conference.get(bySeed(seed)) ?? null, {
          avoid: config.avoidConference,
          maxDistance: config.maxSwapDistance,
        })
      : null;
  return { psi, selection, bracket, config };
}
