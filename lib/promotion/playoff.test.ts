import assert from "node:assert/strict";
import { test } from "node:test";
import type { DivisionRow, SeasonResult } from "./engine";
import { buildPlayoff } from "./playoff";

/** Leagues given as lists of national résumé ranks; a team's id is its rank. */
const result = (leagues: number[][]): SeasonResult => ({
  season: 2026,
  week: 15,
  final: true,
  divisions: leagues.map((ranks, division) =>
    [...ranks].sort((a, b) => a - b).map((n, i): DivisionRow => ({ teamId: n, conference: "C", division, finish: i + 1, score: -n, wins: 8, losses: 4, ties: 0, nationalRank: n, arrival: null, move: null })),
  ),
});
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
// Premier: ranks 1–15 and 41–59. Ranks 16–40 are spread over the lower leagues, 16 in the last one.
const season = result([[...range(1, 15), ...range(41, 59)], range(18, 40), [17, ...range(60, 70)], [16, ...range(71, 90)]]);
const ids = (rows: DivisionRow[]) => rows.map((r) => r.teamId);

test("field: Premier top 20 plus the four best résumés left, from any league", () => {
  const p = buildPlayoff(season, null);
  assert.deepEqual(ids(p.open), [16, 17, 18, 19]);
  assert.deepEqual(ids(p.field), [...range(1, 19), ...range(41, 45)]);
  assert.deepEqual(ids(p.firstOut), [20, 21, 22, 23]);
});

test("an open spot can go to a Premier team below the top 20", () => {
  const p = buildPlayoff(result([range(1, 34), range(35, 68), range(69, 102), range(103, 136)]), null);
  assert.deepEqual(ids(p.open), [21, 22, 23, 24]);
});

test("byes go by résumé and the other seeds by strength", () => {
  // The worst résumé in the field is the strongest team, and the best résumé the weakest.
  const strength = Object.fromEntries(range(1, 90).map((id) => [id, id]));
  const p = buildPlayoff(season, strength);
  assert.deepEqual(ids(p.field), [...range(1, 8), 45, 44, 43, 42, 41, ...range(9, 19).reverse()]);
  assert.equal(p.strengthRank.get(90), 1);
});

test("equal strength goes to the better résumé; an unrated team is seeded last", () => {
  const strength = Object.fromEntries(range(1, 90).filter((id) => id !== 9).map((id) => [id, 0]));
  const seeds = ids(buildPlayoff(season, strength).field);
  assert.equal(seeds[8], 10);
  assert.equal(seeds[23], 9);
});

test("eight byes, and seeds 9-16 host 24-17", () => {
  const { bracket } = buildPlayoff(season, null);
  assert.equal(bracket.byes, 8);
  assert.deepEqual(bracket.firstRound.map((g) => [g.host, g.visitor]), range(9, 16).map((h) => [h, 33 - h]));
  assert.ok(bracket.firstRound.every((g) => !g.swapped && !g.sameConference));
});
