// One call from a season's games and résumé scores to a ranked, selected, seeded and bracketed Pairwise field. Shared
// by the page (in the browser) and scripts/pairwise-field.ts. Pure.

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";
import { buildSeededBracket, type SeededBracket } from "../shared/bracket";
import { championOverrides, selectSeededField, type SeededSelection } from "../shared/select";
import { BYES, PAIRWISE_DEFAULTS, type PairwiseConfig } from "./config";
import { computePairwise, type PairwiseResult } from "./engine";

export { championOverrides, regularWeeks };

export interface PairwisePlayoffInput {
  /** Completed games of the season with an FBS team (postseason games are ignored). */
  games: readonly CGame[];
  fbs: readonly [number, string | null][];
  /** Count games through this stored week. */
  week: number;
  /** The season's last regular-season week. */
  lastRegularWeek: number;
  /** Résumé score per FBS team at `week`. */
  rating: ReadonlyMap<number, number>;
  config?: PairwiseConfig;
  /** Conference -> team id (already resolved from CFBD ids). */
  overrides?: Readonly<Record<string, number>>;
}

export interface PairwisePlayoff {
  pairwise: PairwiseResult;
  selection: SeededSelection;
  bracket: SeededBracket | null;
  config: PairwiseConfig;
}

export function runPairwisePlayoff(input: PairwisePlayoffInput): PairwisePlayoff {
  const config = input.config ?? PAIRWISE_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const pairwise = computePairwise({ games, fbsIds: input.fbs.map(([id]) => id), rating: input.rating, config });
  const selection = selectSeededField({
    games,
    seasonGames: regular,
    fbs: input.fbs,
    order: pairwise.rows.map((r) => r.teamId),
    fieldSize: config.fieldSize,
    championBids: config.championBids,
    seasonComplete: input.week >= input.lastRegularWeek,
    overrides: input.overrides,
  });
  const bySeed = (seed: number) => selection.field[seed - 1];
  const bracket =
    selection.field.length === config.fieldSize
      ? buildSeededBracket(config.fieldSize, BYES[config.fieldSize], (seed) => selection.conference.get(bySeed(seed)) ?? null, {
          avoid: config.avoidConference,
          maxDistance: config.maxSwapDistance,
        })
      : null;
  return { pairwise, selection, bracket, config };
}
