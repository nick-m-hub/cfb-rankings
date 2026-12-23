import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSwaps } from "./config";
import type { SeasonInput, SeasonTeam } from "./engine";
import { LINKED_SWAPS, PAIRS, buildLinkedPlayoff, replayLinked } from "./linked";

const SIZE = 12;
/** Conference c (0–9: upper, lower of each pair in turn) holds team ids c*100 + 1..12. */
const confs = PAIRS.flat().map((t) => t.conference);
const lineup = confs.flatMap((c, i) => Array.from({ length: SIZE }, (_, k): [number, string | null] => [i * 100 + k + 1, c]));
const season = (year: number, teams = lineup, score: (id: number) => number = (id) => -(id % 100) - id / 1e4): SeasonInput => ({
  season: year,
  week: 14,
  final: true,
  teams: teams.map(([id, c]): SeasonTeam => [id, c, score(id), 6, 6, 0]),
});
const ids = (rows: { teamId: number }[]) => rows.map((r) => r.teamId);
const run = (seasons: SeasonInput[], swaps = 2, cfbdId: Record<number, number> = {}) => replayLinked({ seasons, cfbdId }, { swaps });

test("each pair swaps its own teams, sizes hold and nobody leaves a pair", () => {
  const noisy = (y: number) => (id: number) => ((id * 7919 + y * 104729) % 1009) / 100;
  for (let k = LINKED_SWAPS.min; k <= LINKED_SWAPS.max; k++) {
    const r = run([2014, 2015, 2016, 2017].map((y) => season(y, lineup, noisy(y))), k);
    for (const s of r.seasons)
      s.pairs.forEach(([up, low], p) => {
        assert.deepEqual([up.length, low.length], [SIZE, SIZE]);
        assert.ok([...up, ...low].every((t) => Math.floor(t.teamId / 200) === p));
        assert.deepEqual([up.filter((t) => t.move === "down").length, low.filter((t) => t.move === "up").length], [k, k]);
      });
    assert.equal(r.stats.swaps, 4 * 5 * k);
  }
});

test("the first season uses the real conferences; next season the movers have switched", () => {
  const r = run([season(2014), season(2015)]);
  assert.deepEqual(ids(r.seasons[0].pairs[0][0]), Array.from({ length: SIZE }, (_, i) => i + 1));
  assert.deepEqual(ids(r.seasons[1].pairs[0][0]).sort((a, b) => a - b), [...Array.from({ length: 10 }, (_, i) => i + 1), 101, 102]);
  assert.equal(r.stats.climbers, 10);
  assert.equal(r.stats.better, r.stats.swaps);
});

test("national rank covers all of FBS, not just the pair", () => {
  const ranks = run([season(2014)]).seasons[0].pairs.flat(2).map((t) => t.nationalRank).sort((a, b) => a - b);
  assert.deepEqual(ranks, Array.from({ length: SIZE * 10 }, (_, i) => i + 1));
});

test("real realignment is ignored, and 2020 is skipped", () => {
  const moved = lineup.map(([id, c]): [number, string | null] => (id === 601 ? [id, "SEC"] : [id, c]));
  assert.deepEqual(run([season(2014), season(2020), season(2021, moved)]).seasons.map((s) => s.pairs.map((p) => p.map(ids))), run([season(2014), season(2021)]).seasons.map((s) => s.pairs.map((p) => p.map(ids))));
});

test("independents are placed by fit; new teams start in the lower conference", () => {
  const cfbdId = { 1001: 87, 1002: 252, 1003: 2335 };
  const with14: typeof lineup = [...lineup, [1001, "FBS Independents"], [1002, null]];
  const r = run([season(2014, with14), season(2015, [...with14, [1003, "FBS Independents"], [1004, "Sun Belt"], [1005, "Somewhere New"]])], 2, cfbdId);
  assert.ok(ids(r.seasons[0].pairs[4][0]).includes(1001), "Notre Dame in the ACC");
  assert.ok(ids(r.seasons[0].pairs[2][1]).includes(1002), "BYU in the Mountain West");
  for (const [id, pair] of [[1003, 3], [1004, 1], [1005, 3]]) {
    const row = r.seasons[1].pairs[pair][1].find((t) => t.teamId === id);
    assert.equal(row?.arrival, "new");
  }
});

test("playoff: the top four of each upper conference plus the four best résumés left", () => {
  // Team 101 tops its lower conference with the best résumé in the country.
  const r = run([season(2014, lineup, (id) => (id === 101 ? 1 : -(id % 100) - id / 1e4))]);
  const p = buildLinkedPlayoff(r.seasons[0], null);
  assert.equal(new Set(ids(p.field)).size, 24);
  for (let c = 0; c < 10; c += 2) for (let k = 1; k <= 4; k++) assert.ok(ids(p.field).includes(c * 100 + k));
  assert.deepEqual(ids(p.open), [101, 301, 501, 701]);
  assert.equal(p.field[0].teamId, 101);
});

test("swaps outside this model's range fall back to its default", () => {
  assert.equal(parseSwaps("4", LINKED_SWAPS), 4);
  for (const v of ["5", "0", null]) assert.equal(parseSwaps(v, LINKED_SWAPS), 2);
});
