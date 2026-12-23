import assert from "node:assert/strict";
import { test } from "node:test";
import type { SeasonInput, SeasonTeam } from "./engine";
import { PAIRS, replayLinked } from "./linked";
import { SIM, parseRun, simulateLinked, simulatedShare, upperOdds, type SimData, type SimSeason } from "./simulate";

const SIZE = 12;
const confs = PAIRS.flat().map((t) => t.conference);
const lineup = confs.flatMap((c, i) => Array.from({ length: SIZE }, (_, k): [number, string | null] => [i * 100 + k + 1, c]));
const YEARS = [2014, 2015, 2016];
const seasons = YEARS.map((season): SeasonInput => ({ season, week: 14, final: true, teams: lineup.map(([id, c]): SeasonTeam => [id, c, -(id % 100), 6, 6, 0]) }));
const input = { seasons, cfbdId: {} };
/** Upper conferences are 10 points better; within one, lower ids are better. */
const ratings = Object.fromEntries(lineup.map(([id]) => [id, (Math.floor(id / 100) % 2 ? -5 : 5) - (id % 100)]));
const sim = (over: Partial<SimSeason> = {}): SimData => Object.fromEntries(YEARS.map((y) => [y, { ratings, games: [], fcs: [], ...over }]));

test("everyone plays a full schedule, nobody twice, with the right number of conference games", () => {
  for (let run = 1; run <= 5; run++) {
    const r = simulateLinked(input, sim(), { swaps: 2, run });
    for (const s of r.seasons) {
      s.pairs.forEach((pair, p) =>
        pair.forEach((rows, d) => {
          for (const t of rows) {
            assert.equal(t.wins + t.losses, SIM.games);
            assert.equal(t.league![0] + t.league![1], d === 0 && SIM.nineGamePairs.includes(p) ? 9 : 8);
          }
        }),
      );
      const { games } = r.schedules.get(s.season)!;
      assert.equal(new Set(games.map((g) => [g.home, g.away].sort().join("-"))).size, games.length);
      const conf = new Map(s.pairs.flatMap((pair, p) => pair.flatMap((rows, d) => rows.map((t): [number, number] => [t.teamId, p * 2 + d]))));
      assert.ok(games.every((g) => (conf.get(g.home) === conf.get(g.away)) === g.conference));
    }
  }
});

test("the same run gives the same history; another run differs", () => {
  const play = (run: number) => JSON.stringify(simulateLinked(input, sim(), { swaps: 2, run }).seasons);
  assert.equal(play(3), play(3));
  assert.notEqual(play(3), play(4));
});

test("teams are ordered by conference record, then résumé, and résumé rank covers all of FBS", () => {
  for (const s of simulateLinked(input, sim(), { swaps: 2, run: 1 }).seasons) {
    for (const rows of s.pairs.flat())
      rows.slice(1).forEach((r, i) => {
        const above = rows[i];
        assert.ok(above.league![0] > r.league![0] || (above.league![0] === r.league![0] && above.nationalRank < r.nationalRank));
      });
    assert.deepEqual(s.pairs.flat(2).map((t) => t.nationalRank).sort((a, b) => a - b), lineup.map((_, i) => i + 1));
  }
});

test("a real result is kept in every run, once, at its real site", () => {
  // 12 beats 1 in the Big Ten; the rematch (a title game) isn't a second game.
  const data = sim({ games: [[12, 1, 40, 3, 0], [1, 12, 50, 0, 1]] });
  for (let run = 1; run <= 10; run++) {
    const met = simulateLinked(input, data, { swaps: 2, run }).schedules.get(2014)!.games.filter((g) => [g.home, g.away].includes(1) && [g.home, g.away].includes(12));
    assert.deepEqual(met, [{ home: 12, away: 1, neutral: false, homeWon: true, conference: true, score: [40, 3] }]);
  }
});

test("a team whose rivals already have full schedules still gets its games", () => {
  // A real round robin of 9 among the American's first ten teams fills them up; 911 and 912 played nobody.
  const ten = Array.from({ length: 10 }, (_, i) => 901 + i);
  const games = ten.flatMap((a, i) => ten.slice(i + 1).map((b): SimSeason["games"][number] => [a, b, 21, 14, 0]));
  const s = simulateLinked(input, sim({ games }), { swaps: 2, run: 1 }).seasons[0];
  for (const t of s.pairs[4][1]) assert.equal(t.league![0] + t.league![1], 8);
});

test("FCS games count toward the record and use up non-conference games", () => {
  const { seasons: played, schedules } = simulateLinked(input, sim({ fcs: [[1, 45, 0, 0.98]] }), { swaps: 2, run: 1 });
  const row = played[0].pairs[0][0].find((t) => t.teamId === 1)!;
  assert.equal(row.wins + row.losses, SIM.games);
  assert.equal(schedules.get(2014)!.games.filter((g) => g.home === 1 || g.away === 1).length, SIM.games - 1);
});

test("odds: every season's upper-conference places add up, and the better teams hold on more often", () => {
  const odds = upperOdds(input, sim(), 2, 40);
  for (const y of YEARS) assert.ok(Math.abs(Object.values(odds[y]).reduce((a, b) => a + b, 0) - 5 * SIZE) < 0.1);
  assert.equal(odds[2014][1], 1);
  assert.equal(odds[2014][101], 0);
  assert.ok(odds[2016][1] > odds[2016][12]);
});

test("unfinished seasons and seasons without ratings are left out", () => {
  const live = { ...input, seasons: [...seasons.slice(0, 2), { ...seasons[2], final: false }] };
  assert.deepEqual(simulateLinked(live, sim(), { swaps: 2, run: 1 }).seasons.map((s) => s.season), [2014, 2015]);
  const { 2016: _, ...two } = sim();
  void _;
  assert.deepEqual(simulateLinked(input, two, { swaps: 2, run: 1 }).seasons.map((s) => s.season), [2014, 2015]);
});

test("the real-results replay is untouched by simulation fields", () => {
  assert.ok(replayLinked(input, { swaps: 2 }).seasons.every((s) => s.pairs.flat(2).every((r) => r.league === undefined)));
});

test("simulated share counts conference games only; run numbers are checked", () => {
  const g = { home: 1, away: 2, neutral: false, homeWon: true };
  assert.equal(simulatedShare({ fcs: [], games: [{ ...g, conference: true }, { ...g, conference: true, score: [1, 0] }, { ...g, conference: false }] }), 0.5);
  assert.deepEqual([parseRun("7"), parseRun("0"), parseRun("x"), parseRun(null), parseRun("2.5")], [7, 1, 1, 1, 1]);
});
