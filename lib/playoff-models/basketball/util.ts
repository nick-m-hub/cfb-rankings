// Small shared helpers for the Selection Sunday Playoff. Pure.

import type { CGame } from "../../coefficient/engine";
import { headToHead, rankValues } from "../fcs/engine";

/** Competition ranks ("1224"), higher value = better. */
export const competitionRanks = rankValues;
export { headToHead };

/** Regular-season meetings between two teams (counted games, title games included). */
export function meetings(games: readonly CGame[]): (a: number, b: number) => number {
  const n = new Map<string, number>();
  const key = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  for (const g of games) n.set(key(g.h, g.a), (n.get(key(g.h, g.a)) ?? 0) + 1);
  return (a, b) => n.get(key(a, b)) ?? 0;
}
