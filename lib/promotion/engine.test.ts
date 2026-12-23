import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SWAPS, DIVISION_SIZES, MAX_SWAPS, MIN_SWAPS, parseSwaps } from "./config";
import { byConference, replay, swapStats, type ReplayInput, type SeasonInput, type SeasonTeam } from "./engine";

const TEAMS = 136;
const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const start = ids(TEAMS).map((id): [number, number] => [id, -id]);
const cfbdId = Object.fromEntries(ids(200).map((id) => [id, id]));
/** Team ids double as strength: a lower id is better unless `score` says otherwise. */
const season = (year: number, list = ids(TEAMS), score: (id: number) => number | null = (id) => -id, wins: (id: number) => number = () => 6): SeasonInput => ({
  season: year,
  week: 14,
  final: true,
  teams: list.map((id): SeasonTeam => [id, "C", score(id), wins(id), 6, 0]),
});
const run = (seasons: SeasonInput[], swaps = DEFAULT_SWAPS, over: Partial<ReplayInput> = {}) => replay({ start, seasons, cfbdId, ...over }, { swaps });
const members = (r: ReturnType<typeof run>, i: number) => r.seasons[i].divisions.map((d) => d.map((t) => t.teamId));
/** Deterministic shuffled scores. */
const noisy = (seed: number) => (id: number) => ((id * 7919 + seed * 104729) % 1009) / 100;

test("division sizes hold and no team is lost or duplicated, at every swaps setting", () => {
  const seasons = [2014, 2015, 2016, 2017, 2018].map((y, i) => season(y, ids(TEAMS + i), noisy(y)));
  for (let k = MIN_SWAPS; k <= MAX_SWAPS; k++) {
    const r = run(seasons, k);
    r.seasons.forEach((s, i) => {
      assert.deepEqual(s.divisions.slice(0, 3).map((d) => d.length), [...DIVISION_SIZES]);
      const all = s.divisions.flat().map((t) => t.teamId).sort((a, b) => a - b);
      assert.deepEqual(all, ids(TEAMS + i));
      s.divisions.forEach((d, j) => {
        assert.equal(d.filter((t) => t.move === "up").length, j === 0 ? 0 : k);
        assert.equal(d.filter((t) => t.move === "down").length, j === 3 ? 0 : k);
      });
    });
  }
});

test("movers land in the neighboring division next season", () => {
  const r = run([season(2014, undefined, noisy(1)), season(2015, undefined, noisy(2))]);
  const next = new Map(r.seasons[1].divisions.flat().map((t) => [t.teamId, t]));
  for (const t of r.seasons[0].divisions.flat()) {
    const step = t.move === "up" ? -1 : t.move === "down" ? 1 : 0;
    assert.equal(next.get(t.teamId)!.division, t.division + step);
    assert.equal(next.get(t.teamId)!.arrival, t.move === "up" ? "promoted" : t.move === "down" ? "relegated" : null);
  }
});

test("2020 is frozen: skipped, and 2021 follows from 2019", () => {
  const s19 = season(2019, undefined, noisy(3));
  const s21 = season(2021, undefined, noisy(5));
  // Two teams sat 2020 out; leaving them out of 2020 must not cost them their places.
  const s20 = season(2020, ids(TEAMS).filter((id) => id !== 5 && id !== 40), noisy(4));
  assert.deepEqual(run([s19, s20, s21]), run([s19, s21]));
  assert.deepEqual(run([s19, s20, s21]).seasons.map((s) => s.season), [2019, 2021]);
});

test("a new team starts in Division 4; one without a starting rating does too", () => {
  const r = run([season(2014, [...ids(TEAMS), 150], (id) => -id), season(2015, [...ids(TEAMS), 150, 151], (id) => (id === 151 ? 99 : -id))]);
  assert.ok(members(r, 0)[3].includes(150));
  const row = r.seasons[1].divisions[3].find((t) => t.teamId === 151)!;
  assert.equal(row.arrival, "new");
  assert.equal(row.nationalRank, 1);
  assert.equal(row.move, "up");
});

test("a team leaving FBS is replaced from below all the way down, and restarts at the bottom", () => {
  const gone = ids(TEAMS).filter((id) => id !== 1);
  const r = run([season(2014), season(2015, gone), season(2016)]);
  assert.deepEqual(r.seasons[1].divisions.map((d) => d.length), [34, 34, 34, TEAMS - 1 - 102]);
  // With scores matching the start order, 35–40 were promoted, so 41 is the best team left in Division 2.
  const filled = r.seasons[1].divisions.flat().filter((t) => t.arrival === "filled");
  assert.deepEqual(filled.map((t) => [t.teamId, t.division]), [[41, 0], [75, 1], [109, 2]]);
  const back = r.seasons[2].divisions[3].find((t) => t.teamId === 1)!;
  assert.equal(back.arrival, "new");
});

test("ties go to more wins, then the lower CFBD id; teams without a score come last", () => {
  const r = run([season(2014, undefined, (id) => (id === 1 ? null : 0), (id) => (id === 20 ? 9 : 6))]);
  const d1 = members(r, 0)[0];
  assert.deepEqual(d1.slice(0, 3), [20, 2, 3]);
  assert.equal(d1.at(-1), 1);
});

test("same input gives the same output, input is not changed, and season order doesn't matter", () => {
  const seasons = [season(2014, undefined, noisy(1)), season(2015, undefined, noisy(2)), season(2016, undefined, noisy(3))];
  const before = structuredClone(seasons);
  const a = run(seasons);
  assert.deepEqual(run(seasons), a);
  assert.deepEqual(run([...seasons].reverse()), a);
  assert.deepEqual(seasons, before);
});

test("history has one row per season played", () => {
  const r = run([season(2014), season(2015)]);
  assert.deepEqual(r.history.get(40)!.map((h) => [h.season, h.division, h.finish]), [[2014, 1, 6], [2015, 0, 34]]);
});

test("swapStats counts finished swaps and those where the promoted team had the better season", () => {
  // Same order as the start: every promoted team ranks below the team it replaces.
  const inOrder = season(2014);
  assert.deepEqual(swapStats(run([inOrder])), { swaps: 18, better: 0, topDivision: 34 });
  // Reversed order: every promoted team ranks above it. An unfinished season adds no swaps.
  const reversed = season(2014, undefined, (id) => id);
  assert.deepEqual(swapStats(run([reversed, { ...season(2015), final: false }])), { swaps: 18, better: 18, topDivision: 40 });
});

test("byConference counts every team once, orders by the top league, and keeps independents last", () => {
  // A: 30 Premier teams. B: the other 4 plus the rest. Independents (null and a named label) hold team 1 and the last team.
  const conf = (id: number) => (id === 1 ? null : id === TEAMS ? "FBS Independents" : id <= 31 ? "A" : "B");
  const s = season(2014);
  const r = run([{ ...s, teams: s.teams.map(([id, , ...rest]): SeasonTeam => [id, conf(id), ...rest]) }]);
  const rows = byConference(r.seasons[0].divisions, (c) => (c === null || c === "FBS Independents" ? "Ind" : c), "Ind");
  assert.deepEqual(rows.map((x) => [x.name, x.leagues.map((l) => l.length), x.total]), [
    ["A", [30, 0, 0, 0], 30],
    ["B", [3, 34, 34, 33], 104],
    ["Ind", [1, 0, 0, 1], 2],
  ]);
  assert.deepEqual(rows[0].leagues[0].map((t) => t.teamId).slice(0, 3), [2, 3, 4]);
});

test("parseSwaps falls back to the default", () => {
  assert.equal(parseSwaps("3"), 3);
  for (const v of [null, "", "0", "9", "2.5", "x"]) assert.equal(parseSwaps(v), DEFAULT_SWAPS);
});
