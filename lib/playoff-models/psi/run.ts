// One call from a season's games and ratings to a rated, selected, seeded and bracketed PSI field. Shared by the
// page (in the browser) and scripts/psi-field.ts. Pure.

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";
import { buildPsiBracket, type PsiBracket } from "./bracket";
import overridesJson from "./champion-overrides.json";
import { BYES, PSI_DEFAULTS, type PanelModel, type PsiConfig } from "./config";
import { computePsi, type PsiResult } from "./psi";
import { selectPsiField, type PsiSelection } from "./select";

export { regularWeeks };

/** `champion-overrides.json`: season -> conference -> CFBD team id. Beats the title game and record rules. */
export function championOverrides(season: number, teamIdByCfbd: ReadonlyMap<number, number>): Record<string, number> {
  const raw = (overridesJson as Record<string, Record<string, number>>)[String(season)] ?? {};
  const out: Record<string, number> = {};
  for (const [conf, cfbd] of Object.entries(raw)) {
    const id = teamIdByCfbd.get(cfbd);
    if (id === undefined) throw new Error(`champion-overrides.json: ${season} ${conf}: unknown CFBD id ${cfbd}`);
    out[conf] = id;
  }
  return out;
}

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
  selection: PsiSelection;
  bracket: PsiBracket | null;
  config: PsiConfig;
}

export function runPsiPlayoff(input: PsiPlayoffInput): PsiPlayoff {
  const config = input.config ?? PSI_DEFAULTS;
  const regular = input.games.filter((g) => !g.post);
  const games = regular.filter((g) => g.w <= input.week);
  const fbsIds = input.fbs.map(([id]) => id);
  const psi = computePsi({ games, fbsIds, ratings: input.ratings, cfbdIds: input.cfbdIds, config });
  const order = psi.rows.filter((r) => r.rank !== null).map((r) => r.teamId);
  const selection = selectPsiField({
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
      ? buildPsiBracket(config.fieldSize, BYES[config.fieldSize], (seed) => selection.conference.get(bySeed(seed)) ?? null, {
          avoid: config.avoidConference,
          maxDistance: config.maxSwapDistance,
        })
      : null;
  return { psi, selection, bracket, config };
}
