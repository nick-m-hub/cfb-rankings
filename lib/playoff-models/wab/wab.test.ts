import assert from "node:assert/strict";
import { test } from "node:test";
import type { CGame } from "../../coefficient/engine";
import type { PanelModel } from "../psi/config";
import { armyNavyDate, selectionWeeks } from "./army-navy";
import { WAB_DEFAULTS, type WabConfig } from "./config";
import { runWabPlayoff } from "./run";

// 40 teams in four conferences of 10 (team i is in conference i % 4). WAB runs 1 (best) … 40; power runs the other way,
// so selection and seeding can't be confused. Each conference plays a round robin the lower id always wins.
const CONFS = ["A", "B", "C", "D"];
const ids = Array.from({ length: 40 }, (_, i) => i + 1);
const conf = (id: number) => CONFS[id % 4];
const fbs = ids.map((id): [number, string] => [id, conf(id)]);
const games: CGame[] = [];
for (const h of ids) for (const a of ids) if (h < a && conf(h) === conf(a)) games.push({ s: 2026, w: 1 + ((h + a) % 5), h, a, hp: 28, ap: 14 });
const wab = new Map(ids.map((id) => [id, 5 - id / 4]));
const up = (scale: number) => new Map(ids.map((id) => [id, id * scale]));
const ratings = new Map<PanelModel, Map<number, number>>([["SP+", up(1)], ["FPI", up(2)], ["Elo", up(30)], ["SRS", up(1)]]);
const run = (config: Partial<WabConfig> = {}, over: Partial<Parameters<typeof runWabPlayoff>[0]> = {}) =>
  runWabPlayoff({ games, fbs, week: 5, lastRegularWeek: 5, wab, ratings, config: { ...WAB_DEFAULTS, ...config }, ...over });

test("WAB alone picks the field; power alone seeds it", () => {
  const out = run();
  assert.deepEqual(out.selection.field, ids.slice(0, 24));
  assert.deepEqual(out.lines.map(([id]) => id), ids.slice(0, 24).reverse());
  assert.deepEqual(out.selection.firstOut, [25, 26, 27, 28]);
  assert.equal(out.playIn.length, 0);
  assert.equal(out.bracket!.firstRound.length, 8);
});

test("28 teams: the bottom eight by WAB play in, best v worst, for lines 21–24", () => {
  const out = run({ fieldSize: 28, avoidConference: false });
  assert.equal(out.lines.length, 24);
  assert.deepEqual(out.lines.slice(0, 20).map(([id]) => id), ids.slice(0, 20).reverse());
  assert.deepEqual(out.playIn.map((g) => [g.host, g.visitor]).sort((a, b) => a[0] - b[0]), [[21, 28], [22, 27], [23, 26], [24, 25]]);
  // Team 28 is the strongest by power, so its game fills the best play-in line.
  assert.deepEqual(out.playIn.map((g) => [g.seed, g.host]), [[21, 21], [22, 22], [23, 23], [24, 24]]);
  assert.equal(new Set(out.lines.flat()).size, 28);
});

test("play-in and round 1 avoid conference games, counting both possible play-in winners", () => {
  // Put 21 and 28 in one conference (24 and 28 already share one).
  const moved = fbs.map(([id, c]): [number, string] => [id, id === 21 ? "A" : c]);
  const plain = run({ fieldSize: 28, avoidConference: false }, { fbs: moved });
  assert.ok(plain.playIn.some((g) => g.sameConference));
  const out = run({ fieldSize: 28 }, { fbs: moved });
  assert.ok(out.playIn.every((g) => !g.sameConference));
  const c = new Map(moved);
  for (const g of out.bracket!.firstRound) {
    const clash = out.lines[g.visitor - 1].some((id) => c.get(id) === c.get(out.lines[g.host - 1][0]));
    assert.equal(g.sameConference, clash);
  }
});

test("champion bids go to the best champions by WAB, and a low champion plays in", () => {
  // Team 40 wins conference A by override; it is last by WAB.
  const overrides = { A: 40 };
  assert.ok(!run({ championBids: 3 }, { overrides }).selection.field.includes(40));
  const four = run({ championBids: 4 }, { overrides });
  assert.ok(four.selection.field.includes(40));
  assert.equal(four.selection.field.length, 24);
  assert.deepEqual(four.selection.lastIn, [20, 21, 22, 23]);
  const out = run({ championBids: 4, fieldSize: 28, avoidConference: false }, { overrides });
  assert.ok(out.playIn.some((g) => g.host === 21 && g.visitor === 40));
  assert.equal(run({ championBids: 0 }, { overrides }).selection.championBids.size, 0);
});

test("median and average panels can seed differently", () => {
  // One model loves team 1; the median ignores it, the average doesn't.
  const odd = new Map(ratings).set("CORE", new Map(ids.map((id) => [id, id === 1 ? 1e6 : 0])));
  const place = (seedBy: "median" | "mean") => run({ seedBy }, { ratings: odd }).lines.findIndex(([id]) => id === 1);
  assert.ok(place("mean") < place("median"));
});

test("no bracket when too few teams are rated", () => {
  const out = run({}, { wab: new Map([...wab].slice(0, 10)) });
  assert.equal(out.bracket, null);
  assert.deepEqual(out.lines, []);
});

test("Army–Navy day is the second Saturday of December", () => {
  const day = (s: number) => armyNavyDate(s).toISOString().slice(0, 10);
  assert.deepEqual([2018, 2023, 2024, 2025, 2026].map(day), ["2018-12-08", "2023-12-09", "2024-12-14", "2025-12-13", "2026-12-12"]);
});

test("a last week holding only Army–Navy is dropped", () => {
  const g = (w: number, h: number, a: number): CGame => ({ s: 2026, w, h, a, hp: 1, ap: 0 });
  assert.deepEqual(selectionWeeks([g(13, 1, 2), g(14, 3, 4), g(15, 8, 9)], 8, 9), [13, 14]);
  assert.deepEqual(selectionWeeks([g(13, 1, 2), g(14, 8, 9), g(14, 3, 4)], 8, 9), [13, 14]);
  assert.deepEqual(selectionWeeks([g(13, 1, 2), g(14, 3, 4)], 8, 9), [13, 14]);
});
