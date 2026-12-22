// Army–Navy day: the play-in's date, and the reason this model stops one week earlier than the others. Pure.

import type { CGame } from "../../coefficient/engine";
import { regularWeeks } from "../npi/run";

/** The second Saturday of December (every Army–Navy game 2014–2026), as a UTC date. */
export function armyNavyDate(season: number): Date {
  const first = new Date(Date.UTC(season, 11, 1)).getUTCDay();
  return new Date(Date.UTC(season, 11, 1 + ((6 - first + 7) % 7) + 7));
}

/**
 * Regular-season weeks this model can use. The field is set before Army–Navy day, so a last week holding only that
 * game is dropped. (In 2019 and 2020 it shares a stored week with other games, which can't be split, so it stays.)
 */
export function selectionWeeks(games: readonly CGame[], armyId: number | undefined, navyId: number | undefined): number[] {
  const weeks = regularWeeks(games);
  const last = weeks[weeks.length - 1];
  const inLast = games.filter((g) => !g.post && g.w === last);
  const only = inLast.length === 1 ? inLast[0] : undefined;
  const isArmyNavy = only !== undefined && armyId !== undefined && navyId !== undefined && [only.h, only.a].includes(armyId) && [only.h, only.a].includes(navyId);
  return isArmyNavy ? weeks.slice(0, -1) : weeks;
}
