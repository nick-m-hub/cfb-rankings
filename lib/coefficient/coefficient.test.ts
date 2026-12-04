import assert from "node:assert/strict";
import { test } from "node:test";
import { FORMAT_12, FORMAT_24, SCORING_CONFIG, type ScoringConfig } from "./config";
import golden12 from "./fixtures/golden-12.json";
import { CONFS, IND, fixture, team } from "./test-fixture";
import { buildHistory, computePlayoff, windowSeasons, fixClashes, membership, scoreSeason, standings, titleGames, type CGame } from "./engine";

const g = (s: number, w: number, winner: number, loser: number, extra: Partial<CGame> = {}): CGame => ({ s, w, h: winner, a: loser, hp: 30, ap: 10, ...extra });

// ---------------------------------------------------------------------------------------------
// Scoring

test("scoring: non-conference wins, FCS, upset bonus, bowls, CFP", () => {
  // A ranked 1st, B 2nd. 1-4 in A, 5-8 in B, 9 independent, 99 FCS.
  const m = membership(
    [
      [1, "A"], [2, "A"], [3, "A"], [4, "A"],
      [5, "B"], [6, "B"], [7, "B"], [8, "B"],
      [9, null],
    ],
    4,
  );
  const ranks = new Map([["A", 1], ["B", 2]]);
  const games = [
    g(2020, 1, 1, 5), // A over B: 2
    g(2020, 1, 6, 2), // B over A (higher rank): 2 + 1
    g(2020, 2, 1, 99), // over FCS: 0
    g(2020, 3, 1, 2), // conference game: nothing, not a non-conference game
    g(2020, 4, 9, 3), // independent over A: 2 + 1 (independents are unranked)
    g(2020, 4, 4, 9), // A over independent: 2, no bonus
    g(2020, 16, 7, 3, { post: 1 }), // bowl, B over A: 2 + 1 + 1
    g(2020, 16, 1, 8, { post: 1, cfp: "first_round" }), // CFP: 1 berth + win = 4, 8 berth = 2
    g(2020, 17, 8, 1, { post: 1, cfp: "quarterfinal" }), // second CFP game: 1 nothing, 8 berth only once + win
  ];
  const pts = scoreSeason(games, m, ranks, SCORING_CONFIG.points);
  assert.equal(pts.get(1)!.points, 2 + 0 + 2 + 2);
  assert.equal(pts.get(1)!.ncGames, 4); // 5, FCS, two CFP games
  assert.equal(pts.get(1)!.fcsWins, 1);
  assert.equal(pts.get(6)!.points, 3);
  assert.equal(pts.get(9)!.points, 3);
  assert.equal(pts.get(4)!.points, 2);
  assert.equal(pts.get(7)!.points, 4);
  assert.equal(pts.get(8)!.points, 2 + 2);
  assert.equal(pts.get(2)!.points, 0);
  assert.equal(pts.has(99), false);
});

test("scoring: no ranking (first season) means no upset bonus", () => {
  const m = membership([[1, "A"], [5, "B"]], 1);
  const pts = scoreSeason([g(2014, 1, 5, 1)], m, new Map());
  assert.equal(pts.get(5)!.points, 2);
});

test("conferences under the minimum size are independents, so former mates score against each other", () => {
  const m = membership([[1, "Pac-12"], [2, "Pac-12"], [3, "FBS Independents"]], 8);
  assert.equal(m.members.size, 0);
  assert.deepEqual(m.independents, [1, 2, 3]);
  const pts = scoreSeason([g(2024, 1, 1, 2)], m, new Map());
  assert.equal(pts.get(1)!.points, 2);
});

test("a season played as an independent stays scaled after the team joins a conference", () => {
  const data = fixture();
  // IND joins C7 for 2021. In 2020 it had 2 points from 3 non-conference games; typical is 2, so it brings 1.33.
  data.fbs[2021] = data.fbs[2021].map(([id, c]) => [id, id === IND ? "C7" : c] as [number, string | null]);
  const { coefs } = buildHistory(data, 2021, SCORING);
  const c7 = coefs.get(2021)!.conf.get("C7")!;
  assert.equal(c7.seasons[0].season, 2020);
  assert.ok(Math.abs(c7.seasons[0].score - 4 / 3 / 5) < 1e-9, `C7 2020 score ${c7.seasons[0].score}`);
  // Conference teams' seasons are not scaled: C1's 12 points over 4 teams.
  assert.equal(coefs.get(2021)!.conf.get("C1")!.seasons[0].score, 3);
});

// ---------------------------------------------------------------------------------------------
// Standings

test("title game: a game between two teams that already finished a full schedule decides the champion", () => {
  // Six teams, two-game schedules. The champion plays again after the title game, against a team that had
  // also finished its schedule (like Army-Navy, a week after the 2024 AAC title game): that's not the title game.
  const m = membership([[1, "A"], [2, "A"], [3, "A"], [4, "A"], [5, "A"], [6, "A"]], 6);
  const regular = [
    g(2020, 1, 1, 2), g(2020, 1, 3, 5), g(2020, 1, 4, 6),
    g(2020, 2, 1, 6), g(2020, 2, 2, 5), g(2020, 2, 3, 4),
    g(2020, 5, 2, 1), // title game: 2 upsets 1
    g(2020, 6, 2, 5),
  ];
  const tg = titleGames(regular, m).get("A");
  assert.deepEqual([tg?.h, tg?.a], [2, 1]);
  const st = standings(regular, m).byConf.get("A")!;
  assert.equal(st.champion, 2);
  assert.equal(st.by, "title game");
  // Title game excluded from conference records: 1 and 3 are 2-0 (3 better overall), 2 and 4 are 1-1.
  assert.deepEqual(st.order.map((r) => r.teamId), [2, 3, 1, 4, 5, 6]);
  assert.equal(st.order[2].confLosses, 0);
});

test("standings: a busy final week means no title game; two-way ties use head-to-head", () => {
  const m = membership([[1, "A"], [2, "A"], [3, "A"], [4, "A"]], 4);
  const regular = [
    g(2020, 1, 1, 2), g(2020, 1, 3, 4),
    g(2020, 2, 2, 3), g(2020, 2, 4, 1),
    g(2020, 3, 1, 3), g(2020, 3, 2, 4),
  ];
  assert.equal(titleGames(regular, m).size, 0);
  // Two teams playing one game beyond the usual schedule in a busy week isn't a title game either.
  assert.equal(titleGames([...regular, g(2020, 4, 1, 4), g(2020, 4, 2, 3), g(2020, 4, 3, 1)], m).size, 0);
  const st = standings(regular, m).byConf.get("A")!;
  // 1: 2-1, 2: 2-1, 3: 1-2, 4: 1-2. 1 beat 2; 3 beat 4.
  assert.deepEqual(st.order.map((r) => r.teamId), [1, 2, 3, 4]);
  assert.equal(st.by, "record");
});

// ---------------------------------------------------------------------------------------------
// Same-conference swap

test("swap: a clash swaps the lower seed with the nearest 9-12 seed that creates no new clash", () => {
  // Seeds 1-12. 8v9 clash (D, D). Seed 10 is nearest, but moving D there faces 7 (D): skip to 11.
  const confs = ["W", "X", "Y", "Z", "A", "B", "D", "D", "D", "C", "E", "F"];
  const { order, swaps } = fixClashes(confs, 4);
  assert.deepEqual(swaps, [{ pair: [8, 9], swapped: [9, 11] }]);
  assert.equal(confs[order[8] - 1], "E"); // new seed 9
  assert.equal(confs[order[10] - 1], "D"); // new seed 11
});

test("swap: nothing changes without a clash; independents (null) never clash", () => {
  const confs = ["W", "X", "Y", "Z", "A", "B", "C", null, null, "D", "E", "F"];
  const { order, swaps } = fixClashes(confs, 4);
  assert.deepEqual(swaps, []);
  assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

// ---------------------------------------------------------------------------------------------
// Bid allocation on a small fixture: seven 4-team conferences, one independent, one FCS team.

// The fixture's history season is 2020, so these tests don't exclude it (the 2020 exclusion has its own tests).
const SCORING: ScoringConfig = { ...SCORING_CONFIG, minConferenceSize: 4, excludedSeasons: [] };

test("bids: rank bids, Performance Spot, independent takes #5's bid, Champions Path", () => {
  const r = computePlayoff(fixture(), 2021, FORMAT_12, SCORING);
  assert.deepEqual(r.conferences.map((c) => c.conference), CONFS);
  assert.deepEqual(r.conferences.map((c) => c.bids), [4, 3, 2, 1, 0, 0, 0]);
  assert.deepEqual(r.performance.map((p) => p.conference), ["C1"]);
  assert.equal(r.independentIn, IND);
  assert.equal(r.conferences[4].lostToIndependent, true);
  assert.equal(r.field.length, 12);

  // Performance Spot goes to C1's next team in the standings (its 4th).
  const perf = r.field.filter((t) => t.via.kind === "performance");
  assert.deepEqual(perf.map((t) => t.teamId), [team(1, 4)]);

  // Champions Path: C7 (4-0) over C5 (3-1, better coefficient than C6 at 3-1).
  assert.equal(r.playIn?.a.teamId, team(7, 1));
  assert.equal(r.playIn?.b.teamId, team(5, 1));
  assert.equal(r.field.find((t) => t.via.kind === "champions")?.teamId, team(7, 1));
});

test("seeding: byes to the top four champions, then by coefficient and finish, with the clash swapped", () => {
  const r = computePlayoff(fixture(), 2021, FORMAT_12, SCORING);
  const seeds = r.field.map((t) => t.teamId);
  // Before the swap: 5-7 C1, 8-9 C2, 10 C3, 11 IND, 12 C7. 8v9 is C2 v C2 -> 9 and 10 swap.
  assert.deepEqual(seeds, [11, 21, 31, 41, 12, 13, 14, 22, 32, 23, IND, 71]);
  assert.deepEqual(r.swaps, [{ pair: [8, 9], swapped: [9, 10] }]);
  for (const [a, b] of r.firstRound) assert.ok(a.conference === null || a.conference !== b.conference);
  assert.deepEqual(r.firstRound.map(([a, b]) => [a.seed, b.seed]), [[5, 12], [6, 11], [7, 10], [8, 9]]);
});

test("12-team output is identical to before the format refactor", () => {
  const { format, byes, performance, ...rest } = computePlayoff(fixture(), 2021, FORMAT_12, SCORING);
  assert.equal(format, "12");
  assert.equal(byes, 4);
  // The golden file predates multiple Performance Spots, when `performance` was a single entry.
  assert.deepEqual(JSON.parse(JSON.stringify({ ...rest, performance: performance[0] ?? null })), golden12);
});

// ---------------------------------------------------------------------------------------------
// 24-team format: nine 7-team conferences. Coefficients C1 > … > C9 (C1 16/7, C7 4/7); the independent's
// 1.33 beats C7 (the last bid conference) and takes its bid.

const fixture24 = () => fixture({ conferences: 9, size: 7 });

test("24-team: exactly 24 teams, no duplicates, rank bids + Performance Spots + Champions Path", () => {
  const r = computePlayoff(fixture24(), 2021, FORMAT_24, SCORING);
  assert.equal(r.field.length, 24);
  assert.equal(new Set(r.field.map((t) => t.teamId)).size, 24);
  assert.deepEqual(r.field.map((t) => t.seed), Array.from({ length: 24 }, (_, i) => i + 1));
  assert.deepEqual(r.conferences.map((c) => c.bids), [6, 6, 3, 3, 2, 1, 0, 0, 0]);
  assert.equal(r.byes, 8);
  assert.equal(r.playIn, null);
});

test("24-team: the two Performance Spots go to two different conferences, each to its next team", () => {
  // No 2021 non-conference points anywhere, so every conference ties and the better ranks win.
  const r = computePlayoff(fixture24(), 2021, FORMAT_24, SCORING);
  assert.deepEqual(r.performance.map((p) => p.conference), ["C1", "C2"]);
  const perf = r.field.filter((t) => t.via.kind === "performance");
  assert.deepEqual(perf.map((t) => t.teamId).sort(), [team(1, 6), team(2, 6)]);
});

test("24-team: Performance Spots go by this season's regular-season non-conference points, upset bonus included", () => {
  const data = fixture24();
  // C8 beats a C1 team (2 + upset 1 = 3); C9 beats the independent (2, no upset bonus for beating an independent).
  data.games.push(g(2021, 1, team(8, 2), team(1, 7)), g(2021, 1, team(9, 2), IND));
  const r = computePlayoff(data, 2021, FORMAT_24, SCORING);
  assert.deepEqual(r.performance, [
    { conference: "C8", score: 3 / 7 },
    { conference: "C9", score: 2 / 7 },
  ]);
  // C8 and C9 have no rank bids, so their runners-up take the spots and their champions stay in the Champions
  // Path (C7, C8, C9 champions; C7's 7-0 and C8's 6-0 go in on record, then coefficient). Field stays 24.
  const perf = r.field.filter((t) => t.via.kind === "performance").map((t) => t.teamId).sort();
  assert.deepEqual(perf, [team(8, 2), team(9, 2)]);
  assert.deepEqual(r.championsPath.map((s) => s.teamId), [team(7, 1), team(8, 1), team(9, 1)]);
  assert.deepEqual(r.field.filter((t) => t.via.kind === "champions").map((t) => t.teamId), [team(7, 1), team(8, 1)]);
  assert.equal(r.field.length, 24);
  assert.equal(new Set(r.field.map((t) => t.teamId)).size, 24);
  assert.equal(r.conferences.find((c) => c.conference === "C8")!.seasonScore, 3 / 7);
  // The 12-team format still uses last season's score and shows no current-season column.
  const r12 = computePlayoff(data, 2021, FORMAT_12, SCORING);
  assert.deepEqual(r12.performance.map((p) => p.conference), ["C1"]);
  assert.equal(r12.conferences[0].seasonScore, undefined);
});

test("24-team: with no independent in, two bid-less Performance Spot winners still leave a full field", () => {
  const data = fixture24();
  data.games = data.games.filter((x) => x.h !== IND && x.a !== IND); // the independent no longer takes C7's bid
  data.games.push(g(2021, 1, team(8, 2), team(1, 7)), g(2021, 1, team(9, 2), team(2, 7)));
  const r = computePlayoff(data, 2021, FORMAT_24, SCORING);
  assert.equal(r.independentIn, null);
  assert.deepEqual(r.performance.map((p) => p.conference), ["C8", "C9"]);
  assert.deepEqual(r.field.filter((t) => t.via.kind === "champions").map((t) => t.teamId).sort(), [team(8, 1), team(9, 1)]);
  assert.equal(r.field.length, 24);
  assert.equal(new Set(r.field.map((t) => t.teamId)).size, 24);
});

test("24-team: postseason wins don't count toward this season's Performance Spots", () => {
  const data = fixture24();
  data.games.push(g(2021, 2, team(9, 2), team(1, 2), { post: 1 }), g(2021, 2, team(9, 3), team(1, 3), { post: 1 }));
  const r = computePlayoff(data, 2021, FORMAT_24, SCORING);
  assert.deepEqual(r.performance.map((p) => p.conference), ["C1", "C2"]);
});

test("24-team: an independent displacing #7 sends #7's champion into the Champions Path pool", () => {
  const r = computePlayoff(fixture24(), 2021, FORMAT_24, SCORING);
  assert.equal(r.independentIn, IND);
  assert.equal(r.conferences[6].lostToIndependent, true);
  assert.ok(r.championsPath.some((s) => s.teamId === team(7, 1)));
  // Pool: C7 (7-0) ahead of C8 and C9 (6-0); the top two go straight in.
  const cp = r.field.filter((t) => t.via.kind === "champions").map((t) => t.teamId);
  assert.deepEqual(cp, [team(7, 1), team(8, 1)]);
});

test("24-team: byes go to the champions of #1-5, then the runners-up of #1-3", () => {
  const r = computePlayoff(fixture24(), 2021, FORMAT_24, SCORING);
  assert.deepEqual(r.field.slice(0, 8).map((t) => t.teamId), [11, 21, 31, 41, 51, 12, 22, 32]);
  assert.deepEqual(r.firstRound.map(([a, b]) => [a.seed, b.seed]), [[9, 24], [10, 23], [11, 22], [12, 21], [13, 20], [14, 19], [15, 18], [16, 17]]);
});

test("24-team: an empty bye slot goes to the next-best team", () => {
  // Only four ranked conferences: there is no #5 champion, so seed 5 goes to the best team left by the
  // seeds 9-24 rule (C1's third team; its runner-up already holds seed 6).
  const r = computePlayoff(fixture({ conferences: 4, size: 7 }), 2021, FORMAT_24, SCORING);
  assert.deepEqual(r.field.slice(0, 8).map((t) => t.teamId), [11, 21, 31, 41, 13, 12, 22, 32]);
  assert.equal(r.byes, 8);
});

test("swap: 16-team first round swaps within seeds 17-24", () => {
  const byes = ["W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"];
  // 16v17 clash (H, H). Seed 18 is nearest, but H there would face 15 (H): skip to 19.
  const confs = [...byes, "A", "B", "C", "D", "E", "F", "H", "H", "H", "G", "Q", "R", "S", "T", "U", "V"];
  const { order, swaps } = fixClashes(confs, 8);
  assert.deepEqual(swaps, [{ pair: [16, 17], swapped: [17, 19] }]);
  assert.equal(confs[order[16] - 1], "Q");
  assert.equal(confs[order[18] - 1], "H");
});

// ---------------------------------------------------------------------------------------------
// Excluded seasons (2020)

test("window: an excluded season is skipped and the window reaches back one more season", () => {
  const all = new Set([2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.deepEqual(windowSeasons(2025, all, 5, [2020]), [2019, 2021, 2022, 2023, 2024]);
  assert.deepEqual(windowSeasons(2021, all, 5, [2020]), [2015, 2016, 2017, 2018, 2019]);
  assert.deepEqual(windowSeasons(2026, new Set([...all, 2026]), 5, [2020]), [2021, 2022, 2023, 2024, 2025]);
  // Near the start of the data the window is just shorter.
  assert.deepEqual(windowSeasons(2016, all, 5, [2020]), [2014, 2015]);
  assert.deepEqual(windowSeasons(2021, all, 5, []), [2016, 2017, 2018, 2019, 2020]);
});

test("excluding 2020 gives the same field as if 2020 never happened; the Performance Spot uses 2019", () => {
  // Move the fixture's history to 2019, then add a 2020 where every result is reversed (C7 on top).
  const base = fixture();
  const hist2019 = base.games.filter((g) => g.s === 2020).map((g) => ({ ...g, s: 2019 }));
  const flipped2020 = base.games.filter((g) => g.s === 2020).map((g) => ({ ...g, h: g.a, a: g.h }));
  const data = {
    seasons: [2019, 2020, 2021],
    fbs: { 2019: base.fbs[2020], 2020: base.fbs[2020], 2021: base.fbs[2021] },
    games: [...hist2019, ...flipped2020, ...base.games.filter((g) => g.s === 2021)],
  };
  const skip = computePlayoff(data, 2021, FORMAT_12, { ...SCORING, excludedSeasons: [2020] });
  const without2020 = computePlayoff(
    { seasons: [2019, 2021], fbs: { 2019: data.fbs[2019], 2021: data.fbs[2021] }, games: [...hist2019, ...base.games.filter((g) => g.s === 2021)] },
    2021,
    FORMAT_12,
    { ...SCORING, excludedSeasons: [] },
  );
  assert.deepEqual(skip.window, [2019]);
  assert.deepEqual(skip.performance.map((p) => p.conference), ["C1"]);
  assert.deepEqual(skip.field, without2020.field);
  assert.deepEqual(skip.conferences, without2020.conferences);
  // Counting the flipped 2020 changes the order.
  const counted = computePlayoff(data, 2021, FORMAT_12, { ...SCORING, excludedSeasons: [] });
  assert.deepEqual(counted.window, [2019, 2020]);
  assert.notDeepEqual(counted.performance, skip.performance);
});
