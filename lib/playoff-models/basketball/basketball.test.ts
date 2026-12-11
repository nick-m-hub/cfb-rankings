import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import fixture from "../psi/fixtures/2025-regular.json";
import { openSrs } from "../psi/open-srs";
import entries2026 from "./fixtures/2026-entries.json";
import { buildRegions, meetRound, sCurveRegion, type BracketingInput, type Entry } from "./bracketing";
import { BASKETBALL_DEFAULTS, BRACKET_TEAMS } from "./config";
import { quadrantCutoffs, quadrantOf, quadrantScore } from "./engine";
import { pairFour, runBasketballPlayoff } from "./run";

test("quadrant cutoffs: basketball's at 364 teams, scaled down for FBS", () => {
  assert.deepEqual(quadrantCutoffs(364), { home: [30, 75, 160], neutral: [50, 100, 200], away: [75, 135, 240] });
  assert.deepEqual(quadrantCutoffs(136), { home: [11, 28, 60], neutral: [19, 37, 75], away: [28, 50, 90] });
});

test("quadrantOf: site moves the bands; FCS opponents are Q4", () => {
  const c = quadrantCutoffs(136);
  assert.equal(quadrantOf(20, "home", c), 2);
  assert.equal(quadrantOf(20, "away", c), 1);
  assert.equal(quadrantOf(11, "home", c), 1);
  assert.equal(quadrantOf(12, "home", c), 2);
  assert.equal(quadrantOf(91, "away", c), 4);
  assert.equal(quadrantOf(null, "away", c), 4);
});

test("quadrantScore: Q1/Q2 wins up, Q3/Q4 losses down, nothing else counts", () => {
  assert.equal(
    quadrantScore([
      { w: 2, l: 3 },
      { w: 2, l: 1 },
      { w: 4, l: 1 },
      { w: 5, l: 1 },
    ]),
    2 + 1 - 1 - 2,
  );
});

test("S-curve snakes across regions line by line", () => {
  assert.deepEqual(
    Array.from({ length: 12 }, (_, i) => sCurveRegion(i + 1)),
    [0, 1, 2, 3, 3, 2, 1, 0, 0, 1, 2, 3],
  );
});

test("meetRound: 3 v 6 and 4 v 5 in round 1, same half in round 2, else the regional final", () => {
  assert.equal(meetRound(3, 6), 1);
  assert.equal(meetRound(5, 4), 1);
  assert.equal(meetRound(1, 4), 2);
  assert.equal(meetRound(2, 6), 2);
  assert.equal(meetRound(1, 2), 3);
  assert.equal(meetRound(4, 6), 3);
});

const toyEntries = (): Entry[] => Array.from({ length: 24 }, (_, i) => ({ seed: i + 1, teams: [100 + i + 1] }));
const toy = (conf: Record<number, string>, met: Record<string, number> = {}, topFour: (id: number) => boolean = () => true): BracketingInput => ({
  entries: toyEntries(),
  conferenceOf: (id) => conf[id] ?? null,
  meetings: (a, b) => met[`${Math.min(a, b)}:${Math.max(a, b)}`] ?? 0,
  topFour,
});

test("bracketing: no conflicts → straight S-curve", () => {
  const b = buildRegions(toy({}));
  assert.deepEqual(b.moved, []);
  assert.deepEqual(b.lineMoved, []);
  assert.deepEqual(b.conflicts, []);
  assert.deepEqual(b.regions[0], [1, 8, 9, 16, 17, 24]);
  assert.deepEqual(b.semis, [
    [0, 3],
    [1, 2],
  ]);
});

test("bracketing: conference mates never meet in round 1", () => {
  // Seeds 9 (line 3) and 24 (line 6) both S-curve into region 0: a 3 v 6 game.
  const b = buildRegions(toy({ 109: "X", 124: "X" }));
  assert.deepEqual(b.conflicts, []);
  const r9 = b.regionOf.get(9)!;
  assert.ok(r9 !== b.regionOf.get(24) || meetRound(3, 6) > 1);
  assert.equal(b.moved.length, 2);
});

test("bracketing: twice-met conference mates wait for the regional final", () => {
  // Seeds 1 (line 1) and 16 (line 4) would meet in round 2 in region 0.
  const once = buildRegions(toy({ 101: "X", 116: "X" }, { "101:116": 1 }, () => false));
  assert.equal(once.regionOf.get(1), once.regionOf.get(16));
  const twice = buildRegions(toy({ 101: "X", 116: "X" }, { "101:116": 2 }, () => false));
  assert.notEqual(twice.regionOf.get(1), twice.regionOf.get(16));
  assert.deepEqual(twice.conflicts, []);
});

test("bracketing: a conference's top four on lines 1–2 are in different regions", () => {
  // Seeds 1 and 8 both S-curve into region 0.
  const b = buildRegions(toy({ 101: "X", 108: "X" }));
  assert.notEqual(b.regionOf.get(1), b.regionOf.get(8));
  // Not if they aren't among the conference's top four.
  const c = buildRegions(toy({ 101: "X", 108: "X" }, {}, () => false));
  assert.equal(c.regionOf.get(1), c.regionOf.get(8));
});

test("bracketing: round-1 non-conference rematches avoided when cheap", () => {
  const b = buildRegions(toy({}, { "109:124": 1 }));
  assert.ok(!b.conflicts.some((c) => c.kind === "rematch"));
});

test("bracketing: moves a team a line when regions alone can't fix it (2026, nine SEC teams)", () => {
  const conf = entries2026.conference as Record<string, string | null>;
  const met = new Map(entries2026.meetings.map(([a, b, n]) => [`${a}:${b}`, n]));
  const rank = new Map<number, number>();
  const seen = new Map<string, number>();
  for (const id of entries2026.entries.flatMap((e) => e.teams)) {
    const c = conf[id];
    if (!c) continue;
    seen.set(c, (seen.get(c) ?? 0) + 1);
    rank.set(id, seen.get(c)!);
  }
  const t0 = performance.now();
  const b = buildRegions({
    entries: entries2026.entries,
    conferenceOf: (id) => conf[id] ?? null,
    meetings: (a, c) => met.get(`${Math.min(a, c)}:${Math.max(a, c)}`) ?? 0,
    topFour: (id) => (rank.get(id) ?? 99) <= 4,
  });
  assert.ok(performance.now() - t0 < 1000, "bracketing should be interactive");
  assert.deepEqual(
    b.conflicts.filter((c) => c.kind !== "rematch"),
    [],
  );
  assert.ok(b.lineMoved.length > 0);
});

test("pairFour: 1 v 2 / 3 v 4 unless that's a conference game", () => {
  const conf = (id: number) => ({ 1: "A", 2: "A", 3: "B", 4: "C" })[id] ?? null;
  assert.deepEqual(pairFour([1, 2, 3, 4], conf), [
    [1, 3],
    [2, 4],
  ]);
  assert.deepEqual(pairFour([1, 3, 2, 4], conf), [
    [1, 3],
    [2, 4],
  ]);
});

// Real 2025 regular season; Open SRS stands in for the stored Resume and Best-Team inputs.
const fbs = fixture.fbs as [number, string | null][];
const games: CGame[] = (fixture.games as number[][]).map(([w, h, a, hp, ap, n]) => ({ s: 2025, w, h, a, hp, ap, ...(n ? { n: 1 as const } : {}) }));
const lastWeek = Math.max(...games.map((g) => g.w));
const srs = openSrs(games, new Set(fbs.map(([id]) => id)), { marginCap: 24, ridge: 0.01 });
const bestRank = new Map([...srs.ratings].sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i + 1]));
const run = (fieldMode: "first-four" | "plain") =>
  runBasketballPlayoff({ games, fbs, week: lastWeek, lastRegularWeek: lastWeek, resume: srs.ratings, bestRank, cfbdIds: new Map(), config: { ...BASKETBALL_DEFAULTS, fieldMode } });

test("2025 with the First Four: 28 teams, every champion, 4 play-in games, a full bracket", () => {
  const out = run("first-four");
  const { selection } = out;
  assert.equal(selection.field.length, 28);
  assert.equal(selection.entries.length, BRACKET_TEAMS);
  for (const c of selection.champions) assert.ok(selection.bid.get(c.teamId) === "champion");
  assert.equal(selection.firstFour.length, 4);
  assert.deepEqual(
    selection.firstFour.map((g) => g.kind),
    ["at-large", "at-large", "champion", "champion"],
  );
  // The play-in champions are the lowest four on the seed list.
  const champs = selection.field.filter((id) => selection.bid.get(id) === "champion");
  assert.deepEqual(new Set(selection.firstFour.filter((g) => g.kind === "champion").flatMap((g) => g.teams)), new Set(champs.slice(-4)));
  assert.ok(out.bracket);
  assert.equal(out.bracket.regions.flat().length, 24);
});

test("2025 without the First Four: 24 teams, 24 single entries", () => {
  const { selection, bracket } = run("plain");
  assert.equal(selection.field.length, 24);
  assert.equal(selection.firstFour.length, 0);
  assert.ok(selection.entries.every((e) => e.teams.length === 1));
  assert.ok(bracket);
});

test("committee order: rows are in score order, quadrant records add up to decided games", () => {
  const { sheet } = run("plain");
  const rated = sheet.rows.filter((r) => r.score !== null);
  for (let i = 1; i < rated.length; i++) assert.ok(rated[i - 1].score! <= rated[i].score! + 1e-9);
  for (const r of rated) {
    const q = r.quadrants.reduce((s, x) => s + x.w + x.l, 0);
    assert.equal(q, r.wins + r.losses);
  }
});
