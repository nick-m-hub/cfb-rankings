// Small fixture season for coefficient tests: seven 4-team conferences (C1 strongest), one independent, one FCS
// team. 2020 sets the coefficient order; 2021 is the season under test.

import type { CGame, Dataset } from "./engine";

const g = (s: number, w: number, winner: number, loser: number): CGame => ({ s, w, h: winner, a: loser, hp: 30, ap: 10 });

export const CONFS = ["C1", "C2", "C3", "C4", "C5", "C6", "C7"];
export const team = (c: number, k: number) => c * 10 + k; // C1 -> 11, 12, …
export const IND = 90;
export const FCS = 99;

/**
 * Defaults: seven 4-team conferences (the 12-team tests). The 24-team tests use nine 7-team conferences. Same
 * pattern either way: conference i's top team beats every lower conference's top team in 2020.
 */
export function fixture({ conferences = 7, size = 4 }: { conferences?: number; size?: number } = {}): Dataset {
  const fbs: [number, string | null][] = [];
  for (let i = 1; i <= conferences; i++) {
    for (let k = 1; k <= size; k++) fbs.push([team(i, k), `C${i}`]);
  }
  fbs.push([IND, null]);
  const games: CGame[] = [];
  // 2020: each conference's top team beats every lower conference's top team, so the coefficient order
  // is C1 > ... > C7 (C1 6 wins = 12 pts / 4 = 3, C2 2.5, C3 2, C4 1.5, C5 1, C6 0.5, C7 0).
  for (let i = 1; i <= conferences; i++) for (let j = i + 1; j <= conferences; j++) games.push(g(2020, 1, team(i, 1), team(j, 1)));
  // Two FCS wins for every conference team (0 points; typical non-conference games = 2).
  for (let i = 1; i <= conferences; i++) for (let k = 1; k <= size; k++) games.push(g(2020, 2, team(i, k), FCS), g(2020, 3, team(i, k), FCS));
  // Independent: one FBS win in three games -> 2 * 2 / 3 = 1.33, above C5 (1).
  games.push(g(2020, 4, IND, team(7, 2)), g(2020, 5, FCS, IND), g(2020, 6, FCS, IND));
  // 2021: round-robin in every conference, k beats higher k; all in one week so there is no title game.
  for (let i = 1; i <= conferences; i++) {
    for (let a = 1; a <= size; a++) for (let b = a + 1; b <= size; b++) games.push(g(2021, 1, team(i, a), team(i, b)));
  }
  // C5 and C6 champions lose to an FCS team (3-1); C7's goes 4-0. C5 vs C6 ties on record -> coefficient.
  games.push(g(2021, 1, FCS, team(5, 1)), g(2021, 1, FCS, team(6, 1)), g(2021, 1, team(7, 1), FCS));
  return { seasons: [2020, 2021], fbs: { 2020: fbs, 2021: fbs }, games };
}

